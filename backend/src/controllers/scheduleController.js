const { Schedule, Client, Employee, History, Confirmation } = require('../config/database');

// Status que NÃO contam como agendamento existente (para checar duplicidade)
const IGNORED_FOR_DUPLICATE = ['cancelado_cliente', 'encerrado'];
const ACTIVE_STATUSES = ['pendente', 'confirmado', 'em_andamento'];

// Data de hoje no horário de Brasília (AAAA-MM-DD)
function todayBR() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

// O endereço é salvo como "Rua - Bairro - Cidade". Comparamos pela rua,
// sem diferenciar maiúsculas/minúsculas e espaços extras.
function streetKey(address) {
  return (address || '').split(' - ')[0].trim().replace(/\s+/g, ' ').toLowerCase();
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatDateBR(date) {
  const [y, m, d] = (date || '').split('-');
  return d ? `${d}/${m}/${y}` : date;
}

// Procura agendamento já existente para o mesmo cliente, mesmo endereço e mesma data
async function findDuplicate({ client_id, date, address, excludeId = null }) {
  const query = { client_id, date, status: { $nin: IGNORED_FOR_DUPLICATE } };
  if (excludeId) query._id = { $ne: excludeId };
  const sameDay = await Schedule.find(query);
  const key = streetKey(address);
  return sameDay.find(s => streetKey(s.address) === key) || null;
}

const scheduleController = {
  // Listar agendamentos
  async list(req, res) {
    try {
      const { month, year, date, client_id, employee_id, status } = req.query;
      let query = {};

      if (month && year) {
        const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
        const endDate = `${year}-${String(month).padStart(2, '0')}-31`;
        query.date = { $gte: startDate, $lte: endDate };
      }

      if (date) query.date = date;
      if (client_id) query.client_id = client_id;
      if (employee_id) query.employee_ids = employee_id;
      if (status) query.status = status;

      let schedules = await Schedule.find(query).sort({ date: 1, start_time: 1 });

      const enriched = await Promise.all(schedules.map(async (s) => {
        const client = await Client.findById(s.client_id);
        const employees = await Employee.find({ _id: { $in: s.employee_ids } });

        return {
          ...s.toObject(),
          client_name: client ? client.name : 'N/A',
          client_phone: client ? client.phone : '',
          employee_names: employees.map(e => e.name),
          employee_details: employees.map(e => ({ id: e._id, name: e.name, role: e.role }))
        };
      }));

      return res.json(enriched);
    } catch (error) {
      console.error('Erro ao listar agendamentos:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Criar agendamento único
  async create(req, res) {
    try {
      const { client_id, employee_ids, date, start_time, end_time, service, address, notes } = req.body;

      if (!client_id || !date || !start_time || !end_time || !service) {
        return res.status(400).json({ error: 'Campos obrigatórios faltando' });
      }

      if (!employee_ids || !employee_ids.length) {
        return res.status(400).json({ error: 'Pelo menos um funcionário é necessário' });
      }

      // Bloqueia duplicidade: mesmo cliente + mesmo endereço + mesma data
      const duplicate = await findDuplicate({ client_id, date, address });
      if (duplicate) {
        return res.status(409).json({
          error: `Já existe um agendamento para este cliente neste endereço no dia ${formatDateBR(date)} (${duplicate.start_time} às ${duplicate.end_time}). Nada foi criado.`,
          existing_id: duplicate._id
        });
      }

      const schedule = await Schedule.create({
        client_id, employee_ids, date, start_time, end_time,
        service, address: address || '', notes: notes || '',
        status: 'pendente', created_by: req.user.id
      });

      const client = await Client.findById(client_id);
      await History.create({
        schedule_id: schedule._id, user_id: req.user.id,
        action: 'criou_agendamento',
        new_value: `${date} - ${start_time} - ${client?.name || 'N/A'}`,
        timestamp: new Date()
      });

      return res.status(201).json(schedule);
    } catch (error) {
      console.error('Erro ao criar agendamento:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Criar recorrência
  async createRecurring(req, res) {
    try {
      const { client_id, employee_ids, start_date, end_date, frequency, days_of_week, start_time, end_time, service, address, notes } = req.body;

      if (!client_id || !start_date || !end_date || !frequency || !days_of_week || !start_time || !end_time || !service) {
        return res.status(400).json({ error: 'Campos obrigatórios faltando' });
      }

      if (!employee_ids || !employee_ids.length) {
        return res.status(400).json({ error: 'Pelo menos um funcionário é necessário' });
      }

      const generatedDates = generateRecurringDates(start_date, end_date, frequency, days_of_week);

      if (generatedDates.length === 0) {
        return res.status(400).json({ error: 'Nenhuma data gerada. Verifique o período e dias selecionados.' });
      }

      // Verifica quais datas já têm agendamento neste cliente + endereço
      const existing = await Schedule.find({
        client_id,
        date: { $gte: generatedDates[0], $lte: generatedDates[generatedDates.length - 1] },
        status: { $nin: IGNORED_FOR_DUPLICATE }
      });
      const key = streetKey(address);
      const takenDates = new Set(existing.filter(s => streetKey(s.address) === key).map(s => s.date));

      const datesToCreate = [...new Set(generatedDates)].filter(d => !takenDates.has(d));
      const skippedDates = generatedDates.filter(d => takenDates.has(d));

      if (datesToCreate.length === 0) {
        return res.status(409).json({
          error: `Todos os ${generatedDates.length} dias desse período já têm agendamento para este cliente neste endereço. Nada foi criado.`,
          skipped: skippedDates.length
        });
      }

      const createdSchedules = [];
      for (const date of datesToCreate) {
        const schedule = await Schedule.create({
          client_id, employee_ids, date, start_time, end_time,
          service, address: address || '', notes: notes || '',
          status: 'pendente', created_by: req.user.id
        });
        createdSchedules.push(schedule);
      }

      const client = await Client.findById(client_id);
      await History.create({
        user_id: req.user.id,
        action: 'criou_recorrencia',
        new_value: `${client?.name || 'N/A'} - ${frequency} - ${createdSchedules.length} agendamentos${skippedDates.length ? ` (${skippedDates.length} já existiam e foram pulados)` : ''}`,
        timestamp: new Date()
      });

      return res.status(201).json({
        schedules: createdSchedules,
        total_generated: createdSchedules.length,
        skipped: skippedDates.length,
        skipped_dates: skippedDates
      });
    } catch (error) {
      console.error('Erro ao criar recorrência:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Atualizar status
  async updateStatus(req, res) {
    try {
      const { status } = req.body;
      const validStatuses = ['pendente', 'confirmado', 'em_andamento', 'concluido', 'concluido_ressalva', 'cancelado_cliente', 'funcionario_faltou', 'encerrado'];

      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Status inválido' });
      }

      const schedule = await Schedule.findById(req.params.id);
      if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });

      const oldStatus = schedule.status;
      schedule.status = status;
      await schedule.save();

      await History.create({
        schedule_id: schedule._id, user_id: req.user.id,
        action: 'alterou_status', old_value: oldStatus, new_value: status,
        timestamp: new Date()
      });

      if (['concluido', 'concluido_ressalva'].includes(status)) {
        await Confirmation.create({
          schedule_id: schedule._id, employee_id: req.user.id,
          status: status, confirmed_at: new Date()
        });
      }

      return res.json(schedule);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Substituir funcionário
  // Troca o colaborador em TODOS os agendamentos futuros (de hoje em diante),
  // em qualquer mês. Agendamentos passados ou já concluídos não são alterados.
  // Se client_id for enviado, troca só nos agendamentos daquele cliente
  // (e, se address for enviado, só naquele endereço).
  async replaceEmployee(req, res) {
    try {
      // mode: 'one_day' = só um dia (falta/imprevisto) | 'permanent' = de hoje em diante
      const { old_employee_id, new_employee_id, client_id, address, start_date, end_date, mode, date: oneDay, reason } = req.body;

      if (!old_employee_id || !new_employee_id) {
        return res.status(400).json({ error: 'Selecione o funcionário atual e o novo funcionário' });
      }

      if (old_employee_id.toString() === new_employee_id.toString()) {
        return res.status(400).json({ error: 'O novo funcionário precisa ser diferente do atual' });
      }

      const today = todayBR();
      const isOneDay = mode === 'one_day';
      const targetDay = isOneDay ? (oneDay || today) : null;

      if (isOneDay && targetDay < today) {
        return res.status(400).json({ error: 'Não é possível substituir em um dia que já passou' });
      }

      const query = {
        employee_ids: old_employee_id,
        status: { $in: ACTIVE_STATUSES }
      };
      if (isOneDay) {
        query.date = targetDay;
      } else {
        query.date = { $gte: start_date && start_date > today ? start_date : today };
        if (end_date) query.date.$lte = end_date;
      }
      if (client_id) query.client_id = client_id;

      if (address) {
        // O endereço vem como "Rua - Bairro - Cidade"; comparamos pela rua
        const street = address.split(' - ')[0].trim();
        if (street) {
          const escaped = street.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          query.address = { $regex: escaped, $options: 'i' };
        }
      }

      const schedules = await Schedule.find(query);

      if (schedules.length === 0) {
        return res.status(404).json({
          error: isOneDay
            ? `Nenhum agendamento desse funcionário no dia ${formatDateBR(targetDay)} para os filtros escolhidos. Nada foi alterado.`
            : 'Nenhum agendamento futuro encontrado com esse funcionário para os filtros escolhidos. Nada foi alterado.'
        });
      }

      let updatedCount = 0;
      for (const schedule of schedules) {
        const ids = schedule.employee_ids.map(id =>
          id.toString() === old_employee_id.toString() ? new_employee_id.toString() : id.toString()
        );
        // Evita o mesmo funcionário duas vezes no mesmo agendamento
        schedule.employee_ids = [...new Set(ids)];
        schedule.updated_at = new Date();
        await schedule.save();
        updatedCount++;
      }

      const [oldEmp, newEmp, client] = await Promise.all([
        Employee.findById(old_employee_id),
        Employee.findById(new_employee_id),
        client_id ? Client.findById(client_id) : null
      ]);

      const oldName = oldEmp ? oldEmp.name : old_employee_id;
      const newName = newEmp ? newEmp.name : new_employee_id;

      if (isOneDay) {
        // Registra no histórico de cada agendamento que foi uma substituição pontual (falta/imprevisto)
        for (const schedule of schedules) {
          await History.create({
            schedule_id: schedule._id,
            user_id: req.user.id,
            action: 'substituicao_pontual',
            old_value: oldName,
            new_value: `${newName} - ${formatDateBR(targetDay)} - Motivo: ${reason || 'Falta/imprevisto'}`,
            timestamp: new Date()
          });
        }
      } else {
        await History.create({
          user_id: req.user.id,
          action: 'substituicao_permanente',
          old_value: oldName,
          new_value: `${newName} - ${updatedCount} agendamento(s)${client ? ' - ' + client.name : ''}${address ? ' - ' + address : ''} (a partir de ${formatDateBR(today)})`,
          timestamp: new Date()
        });
      }

      return res.json({
        message: 'Substituição realizada com sucesso',
        updated_schedules: updatedCount,
        mode: isOneDay ? 'one_day' : 'permanent',
        from_date: isOneDay ? targetDay : today
      });
    } catch (error) {
      console.error('Erro ao substituir:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Substituição permanente
  async replaceEmployeePermanent(req, res) {
    try {
      const { old_employee_id, new_employee_id } = req.body;

      if (!old_employee_id || !new_employee_id) {
        return res.status(400).json({ error: 'IDs obrigatórios' });
      }

      const today = new Date().toISOString().split('T')[0];

      const schedules = await Schedule.find({
        employee_ids: old_employee_id,
        date: { $gte: today },
        status: { $in: ['pendente', 'confirmado', 'em_andamento'] }
      });

      let updatedCount = 0;

      for (const schedule of schedules) {
        schedule.employee_ids = schedule.employee_ids.map(id =>
          id.toString() === old_employee_id.toString() ? new_employee_id : id
        );
        await schedule.save();
        updatedCount++;
      }

      await History.create({
        user_id: req.user.id,
        action: 'substituicao_permanente',
        old_value: old_employee_id, new_value: new_employee_id,
        timestamp: new Date()
      });

      return res.json({
        message: 'Substituição permanente realizada com sucesso',
        updated_schedules: updatedCount,
        period: `A partir de ${today}`
      });
    } catch (error) {
      console.error('Erro na substituição permanente:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Alterar dias de recorrência
  async updateRecurrenceDays(req, res) {
    try {
      const { client_id, address, old_days, new_days } = req.body;

      if (!client_id || !new_days || !new_days.length) {
        return res.status(400).json({ error: 'Cliente e novos dias são obrigatórios' });
      }

      const today = new Date().toISOString().split('T')[0];

      let query = {
        client_id,
        date: { $gte: today },
        status: { $in: ['pendente', 'confirmado', 'em_andamento'] }
      };

      if (address) {
        query.address = { $regex: address, $options: 'i' };
      }

      const schedules = await Schedule.find(query);

      if (schedules.length === 0) {
        return res.status(404).json({
          error: 'Nenhum agendamento futuro encontrado para este cliente/endereço',
          suggestion: 'Crie uma nova recorrência com os novos dias'
        });
      }

      const deleteResult = await Schedule.deleteMany(query);

      const newSchedules = [];
      const firstSchedule = schedules[0];
      const lastDate = schedules[schedules.length - 1].date;

      const generatedDates = generateRecurringDates(today, lastDate, 'semanal', new_days);

      for (const date of generatedDates) {
        const schedule = await Schedule.create({
          client_id,
          employee_ids: firstSchedule.employee_ids,
          date,
          start_time: firstSchedule.start_time,
          end_time: firstSchedule.end_time,
          service: firstSchedule.service,
          address: firstSchedule.address,
          notes: firstSchedule.notes || '',
          status: 'pendente',
          created_by: req.user.id
        });
        newSchedules.push(schedule);
      }

      await History.create({
        user_id: req.user.id,
        action: 'alterou_dias_recorrencia',
        old_value: old_days?.join(', ') || 'N/A',
        new_value: new_days.join(', '),
        timestamp: new Date()
      });

      return res.json({
        message: 'Recorrência alterada com sucesso',
        removed: deleteResult.deletedCount,
        created: newSchedules.length,
        new_days: new_days
      });
    } catch (error) {
      console.error('Erro ao alterar recorrência:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Relatório mensal
  async getReport(req, res) {
    try {
      const { client_id, month, year } = req.query;

      if (!client_id || !month || !year) {
        return res.status(400).json({ error: 'client_id, month e year são obrigatórios' });
      }

      const client = await Client.findById(client_id);
      if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const endDate = `${year}-${String(month).padStart(2, '0')}-31`;

      const schedules = await Schedule.find({
        client_id, date: { $gte: startDate, $lte: endDate }
      }).sort({ date: 1 });

      const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
      const statusLabels = {
        pendente: 'Pendente', confirmado: 'Confirmado', em_andamento: 'Em Andamento',
        concluido: 'Concluído', concluido_ressalva: 'Concluído c/ Ressalva',
        cancelado_cliente: 'Cancelado pelo Cliente', funcionario_faltou: 'Funcionário Faltou',
        encerrado: 'Atendimento Encerrado'
      };

      const summary = {
        total: schedules.length,
        concluido: schedules.filter(s => s.status === 'concluido').length,
        concluido_ressalva: schedules.filter(s => s.status === 'concluido_ressalva').length,
        cancelado_cliente: schedules.filter(s => s.status === 'cancelado_cliente').length,
        funcionario_faltou: schedules.filter(s => s.status === 'funcionario_faltou').length,
        encerrado: schedules.filter(s => s.status === 'encerrado').length,
        outros: schedules.filter(s => ['pendente', 'confirmado', 'em_andamento'].includes(s.status)).length
      };

      const schedulesDetailed = await Promise.all(schedules.map(async (s) => {
        const employees = await Employee.find({ _id: { $in: s.employee_ids } });
        const [y, m, d] = s.date.split('-').map(Number);
        const scheduleDate = new Date(y, m - 1, d, 12, 0, 0);

        return {
          date: s.date,
          weekday: weekdays[scheduleDate.getDay()] || '',
          start_time: s.start_time,
          end_time: s.end_time,
          service: s.service,
          address: s.address,
          employees: employees.map(e => e.name),
          status: s.status,
          status_label: statusLabels[s.status] || s.status
        };
      }));

      const csvHeader = 'Data;Dia;Horário;Serviço;Endereço;Funcionários;Status';
      const csvRows = schedulesDetailed.map(s => {
        const [year, month, day] = s.date.split('-');
        const formattedDate = `${day}/${month}/${year}`;
        return `${formattedDate};${s.weekday};${s.start_time}-${s.end_time};${s.service};"${s.address}";"${s.employees.join(', ')}";${s.status_label}`;
      });
      const exportCsv = [csvHeader, ...csvRows].join('\n');

      return res.json({
        client: { name: client.name, phone: client.phone },
        period: `${month}/${year}`,
        summary,
        schedules: schedulesDetailed,
        export_csv: exportCsv
      });
    } catch (error) {
      console.error('Erro ao gerar relatório:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Buscar por ID
  async getById(req, res) {
    try {
      const schedule = await Schedule.findById(req.params.id);
      if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });

      const client = await Client.findById(schedule.client_id);
      const employees = await Employee.find({ _id: { $in: schedule.employee_ids } });

      return res.json({ ...schedule.toObject(), client_details: client, employee_details: employees });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  },

  // Atualizar agendamento
  async update(req, res) {
    try {
      const { date, start_time, end_time, service, address, notes, employee_ids } = req.body;
      const updateData = {};

      if (date) updateData.date = date;
      if (start_time) updateData.start_time = start_time;
      if (end_time) updateData.end_time = end_time;
      if (service) updateData.service = service;
      if (address !== undefined) updateData.address = address;
      if (notes !== undefined) updateData.notes = notes;
      if (employee_ids) updateData.employee_ids = employee_ids;

      // Se mudou a data ou o endereço, confere se não vai duplicar
      if (date || address !== undefined) {
        const current = await Schedule.findById(req.params.id);
        if (!current) return res.status(404).json({ error: 'Agendamento não encontrado' });
        const newDate = date || current.date;
        const newAddress = address !== undefined ? address : current.address;
        if (!IGNORED_FOR_DUPLICATE.includes(current.status) &&
            (newDate !== current.date || streetKey(newAddress) !== streetKey(current.address))) {
          const duplicate = await findDuplicate({ client_id: current.client_id, date: newDate, address: newAddress, excludeId: current._id });
          if (duplicate) {
            return res.status(409).json({
              error: `Já existe um agendamento para este cliente neste endereço no dia ${formatDateBR(newDate)}. Nada foi alterado.`
            });
          }
        }
      }
      updateData.updated_at = new Date();

      const schedule = await Schedule.findByIdAndUpdate(req.params.id, updateData, { new: true });

      if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });

      await History.create({
        schedule_id: schedule._id, user_id: req.user.id,
        action: 'atualizou_agendamento',
        new_value: `${schedule.date} - ${schedule.start_time}`,
        timestamp: new Date()
      });

      return res.json(schedule);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  },

  // Remover agendamento
  async remove(req, res) {
    try {
      const schedule = await Schedule.findByIdAndDelete(req.params.id);

      if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });

      const client = await Client.findById(schedule.client_id);
      const clientName = client ? client.name : 'Cliente desconhecido';

      await History.create({
        schedule_id: req.params.id, user_id: req.user.id,
        action: 'removeu_agendamento',
        old_value: `${schedule.date} - ${schedule.start_time} - ${clientName}`,
        new_value: 'Agendamento excluído',
        timestamp: new Date()
      });

      return res.json({ message: 'Agendamento removido com sucesso' });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  },

  // Excluir em lote por cliente
  async removeByClient(req, res) {
    try {
      const { client_id } = req.params;

      const result = await Schedule.deleteMany({
        client_id,
        status: { $in: ['pendente', 'confirmado', 'em_andamento'] }
      });

      await History.create({
        user_id: req.user.id,
        action: 'removeu_agendamentos_lote',
        old_value: `Cliente ID: ${client_id}`,
        new_value: `${result.deletedCount} agendamentos excluídos`,
        timestamp: new Date()
      });

      return res.json({
        message: `${result.deletedCount} agendamentos excluídos com sucesso`,
        deleted_count: result.deletedCount
      });
    } catch (error) {
      console.error('Erro ao excluir em lote:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Encerrar atendimento de um cliente em um ou mais endereços, a partir de uma data.
  // Os agendamentos NÃO são apagados: ficam com status 'encerrado' (registro de quem e quando).
  // Agendamentos anteriores à data e os outros endereços não são alterados.
  // Envie preview: true para só contar, sem alterar nada.
  async endService(req, res) {
    try {
      const { client_id, addresses, end_date, preview } = req.body;

      if (!client_id) return res.status(400).json({ error: 'Selecione o cliente' });

      const today = todayBR();
      const fromDate = end_date || today;
      if (fromDate < today) {
        return res.status(400).json({ error: 'A data de encerramento não pode ser no passado' });
      }

      const query = {
        client_id,
        date: { $gte: fromDate },
        status: { $in: ACTIVE_STATUSES }
      };

      const list = Array.isArray(addresses) ? addresses.filter(Boolean) : [];
      if (list.length > 0) {
        query.$or = list.map(addr => {
          const street = addr.split(' - ')[0].trim();
          return { address: { $regex: '^\\s*' + escapeRegex(street), $options: 'i' } };
        });
      }

      const schedules = await Schedule.find(query);

      if (preview) {
        return res.json({ count: schedules.length, from_date: fromDate });
      }

      if (schedules.length === 0) {
        return res.status(404).json({ error: 'Nenhum agendamento futuro encontrado para este cliente/endereço. Nada foi alterado.' });
      }

      const now = new Date();
      for (const schedule of schedules) {
        schedule.previous_status = schedule.status;
        schedule.status = 'encerrado';
        schedule.ended_at = now;
        schedule.ended_by = req.user.id;
        schedule.updated_at = now;
        await schedule.save();
      }

      const client = await Client.findById(client_id);
      await History.create({
        user_id: req.user.id,
        action: 'encerrou_atendimento',
        old_value: `${client?.name || client_id}${list.length ? ' - ' + list.join(' | ') : ' - todos os endereços'}`,
        new_value: `${schedules.length} agendamento(s) encerrado(s) a partir de ${formatDateBR(fromDate)}`,
        timestamp: now
      });

      return res.json({
        message: `${schedules.length} agendamento(s) encerrado(s) a partir de ${formatDateBR(fromDate)}`,
        ended_count: schedules.length,
        from_date: fromDate
      });
    } catch (error) {
      console.error('Erro ao encerrar atendimento:', error);
      return res.status(500).json({ error: error.message });
    }
  },

  // Enviar agenda via WhatsApp
  async sendDailyScheduleWhatsApp(req, res) {
    try {
      const { date, phones } = req.body;

      if (!date || !phones || !phones.length) {
        return res.status(400).json({ error: 'Data e telefones são obrigatórios' });
      }

      // Atendimentos encerrados não entram na agenda enviada
      const schedules = await Schedule.find({ date, status: { $ne: 'encerrado' } }).sort({ start_time: 1 });

      const enriched = await Promise.all(schedules.map(async (s) => {
        const client = await Client.findById(s.client_id);
        const employees = await Employee.find({ _id: { $in: s.employee_ids } });
        return {
          ...s.toObject(),
          client_name: client ? client.name : 'N/A',
          client_phone: client ? client.phone : '',
          employee_names: employees.map(e => e.name),
        };
      }));

      const { sendDailySchedule } = require('../services/whatsappService');

      let sent = 0;
      let errors = 0;

      for (const phone of phones) {
        try {
          await sendDailySchedule(phone, date, enriched);
          sent++;
        } catch (error) {
          console.error(`Erro ao enviar para ${phone}:`, error.message);
          errors++;
        }
      }

      return res.json({
        message: `Agenda enviada para ${sent} número(s)${errors > 0 ? ` (${errors} falha(s))` : ''}`,
        sent,
        errors,
        total_schedules: enriched.length
      });
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
};

// Função auxiliar para gerar datas recorrentes
function generateRecurringDates(startDate, endDate, frequency, daysOfWeek) {
  const dates = [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd, 12, 0, 0);
  const end = new Date(ey, em - 1, ed, 12, 0, 0);

  const dayMap = {
    'Dom': 0, 'Seg': 1, 'Ter': 2, 'Qua': 3,
    'Qui': 4, 'Sex': 5, 'Sab': 6,
    'Segunda': 1, 'Terça': 2, 'Quarta': 3,
    'Quinta': 4, 'Sexta': 5, 'Sábado': 6, 'Domingo': 0
  };

  const targetDays = daysOfWeek.map(d => dayMap[d] !== undefined ? dayMap[d] : parseInt(d));

  if (frequency === 'semanal') {
    let current = new Date(start);
    while (current <= end) {
      if (targetDays.includes(current.getDay())) {
        const y = current.getFullYear();
        const m = String(current.getMonth() + 1).padStart(2, '0');
        const d = String(current.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d}`);
      }
      current.setDate(current.getDate() + 1);
    }
  } else if (frequency === 'quinzenal') {
    let current = new Date(start);
    let lastFoundDate = null;

    while (current <= end) {
      if (targetDays.includes(current.getDay())) {
        if (lastFoundDate === null) {
          const y = current.getFullYear();
          const m = String(current.getMonth() + 1).padStart(2, '0');
          const d = String(current.getDate()).padStart(2, '0');
          dates.push(`${y}-${m}-${d}`);
          lastFoundDate = new Date(current);
        } else {
          const diffDays = Math.floor((current - lastFoundDate) / (1000 * 60 * 60 * 24));
          if (diffDays >= 14) {
            const y = current.getFullYear();
            const m = String(current.getMonth() + 1).padStart(2, '0');
            const d = String(current.getDate()).padStart(2, '0');
            dates.push(`${y}-${m}-${d}`);
            lastFoundDate = new Date(current);
          }
        }
      }
      current.setDate(current.getDate() + 1);
    }
  } else if (frequency === 'mensal') {
    const dayOfMonth = start.getDate();
    let current = new Date(start.getFullYear(), start.getMonth(), dayOfMonth, 12, 0, 0);
    while (current <= end) {
      if (current >= start && current <= end) {
        const y = current.getFullYear();
        const m = String(current.getMonth() + 1).padStart(2, '0');
        const d = String(current.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d}`);
      }
      current.setMonth(current.getMonth() + 1);
    }
  }

  return dates;
}

module.exports = scheduleController;