import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import Modal from '../components/Common/Modal';
import StatusBadge from '../components/Common/StatusBadge';
import {
  Plus, Repeat, UserCheck, Calendar, ChevronLeft, ChevronRight,
  Clock, MapPin, Users, Phone, X, RefreshCw, Trash2, Edit3,
  Building2, CheckCircle2, AlertTriangle, CheckSquare, Square, ExternalLink, Ban,
} from 'lucide-react';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const SERVICE_TYPES = [
  'Diária Completa - Limpeza Residencial', 'Diária Completa - Limpeza de Apartamento',
  'Diária Completa - Limpeza Pós-Obra', 'Diária Completa - Limpeza de Alojamento',
  'Diária Completa - Limpeza de Escritório', 'Diária Completa - Limpeza de Condomínio',
  'Diária Completa - Limpeza de Igreja', 'Diária Completa - Limpeza de Escola',
  'Diária Completa - Limpeza de Loja', 'Diária Completa - Limpeza de Loja',
  'Meia Diária - Limpeza Residencial', 'Meia Diária - Limpeza de Apartamento',
  'Meia Diária - Limpeza de Alojamento', 'Meia Diária - Limpeza de Escritório',
  'Meia Diária - Limpeza de Condomínio', 'Meia Diária - Limpeza de Igreja',
  'Meia Diária - Limpeza de Escola', 'Meia Diária - Limpeza de Loja',
];

const STATUS_OPTIONS = [
  { value: 'pendente', label: 'Pendente' }, { value: 'confirmado', label: 'Confirmado' },
  { value: 'em_andamento', label: 'Em Andamento' }, { value: 'concluido', label: 'Concluído' },
  { value: 'concluido_ressalva', label: 'Concluído c/ Ressalva' },
  { value: 'cancelado_cliente', label: 'Cancelado pelo Cliente' },
  { value: 'funcionario_faltou', label: 'Funcionário Faltou' },
  { value: 'encerrado', label: 'Atendimento Encerrado' },
];

// Data de hoje no horário de Brasília (AAAA-MM-DD)
const todayBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const fullAddress = (addr) => `${addr.street} - ${addr.neighborhood} - ${addr.city}`;
const EMPTY_REPLACE = { client_id: '', address: '', old_employee_id: '', new_employee_id: '', mode: 'one_day', date: '', reason: '' };

export default function Schedule() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [schedules, setSchedules] = useState([]);
  const [filteredSchedules, setFilteredSchedules] = useState([]);
  const [clients, setClients] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [viewMode, setViewMode] = useState('month');
  const [notification, setNotification] = useState(null);
  
  const [showNewModal, setShowNewModal] = useState(false);
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [showReplaceModal, setShowReplaceModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showQuickReplaceModal, setShowQuickReplaceModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteLoteModal, setShowDeleteLoteModal] = useState(false);
  const [showBulkStatusModal, setShowBulkStatusModal] = useState(false);
  const [showRecurrenceEditModal, setShowRecurrenceEditModal] = useState(false);
  const [endServiceData, setEndServiceData] = useState({ client_id: '', addresses: [], end_date: '' });
  const [endServiceAddresses, setEndServiceAddresses] = useState([]);
  const [selectedClientAddresses, setSelectedClientAddresses] = useState([]);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [selectedSchedules, setSelectedSchedules] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [recurrenceEditData, setRecurrenceEditData] = useState({
    client_id: '',
    address: '',
    old_days: [],
    new_days: [],
  });

  const [formData, setFormData] = useState({
    client_id: '', employee_ids: [], date: '', start_time: '07:00', end_time: '17:00',
    service: 'Limpeza Comercial', address: '', notes: '',
  });

  const [recurringData, setRecurringData] = useState({
    client_id: '', employee_ids: [], start_date: '', end_date: '',
    frequency: 'semanal', days_of_week: [], start_time: '07:00', end_time: '17:00',
    service: 'Limpeza Comercial', address: '', notes: '',
  });

  const [replaceData, setReplaceData] = useState({ ...EMPTY_REPLACE });

  const [statusData, setStatusData] = useState({ schedule_id: null, status: '' });
  const [quickReplaceData, setQuickReplaceData] = useState({
    schedule_id: null, client_name: '', address: '', date: '',
    old_employee_id: '', old_employee_name: '', new_employee_id: '',
  });

  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadSchedules = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get('/schedules', {
        params: { month: currentMonth + 1, year: currentYear }
      });
      setSchedules(response.data);
      setSelectedSchedules([]);
    } catch (error) {
      console.error('Erro ao carregar agenda:', error);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, currentYear]);

  const loadClients = async () => {
    try {
      const response = await api.get('/clients', { params: { active: true } });
      // Ordenar clientes em ordem alfabética
      const sorted = response.data.sort((a, b) => a.name.localeCompare(b.name));
      setClients(sorted);
    } catch (error) {
      console.error('Erro ao carregar clientes:', error);
    }
  };

  const loadEmployees = async () => {
    try {
      const response = await api.get('/employees', { params: { active: true } });
      // Ordenar funcionários em ordem alfabética
      const sorted = response.data.sort((a, b) => a.name.localeCompare(b.name));
      setEmployees(sorted);
    } catch (error) {
      console.error('Erro ao carregar funcionários:', error);
    }
  };

  useEffect(() => {
    loadSchedules();
    loadClients();
    loadEmployees();
  }, [loadSchedules]);

  useEffect(() => {
    filterSchedulesByView();
  }, [schedules, viewMode, currentDate]);

  const filterSchedulesByView = () => {
    const today = new Date();
    if (viewMode === 'month') {
      setFilteredSchedules(schedules);
    } else if (viewMode === 'week') {
      const startOfWeek = new Date(currentDate);
      const day = startOfWeek.getDay();
      const diff = startOfWeek.getDate() - day + (day === 0 ? -6 : 1);
      startOfWeek.setDate(diff);
      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6);
      const filtered = schedules.filter(s => {
        if (!s.date) return false;
        const scheduleDate = new Date(s.date + 'T12:00:00');
        return scheduleDate >= startOfWeek && scheduleDate <= endOfWeek;
      });
      setFilteredSchedules(filtered);
    } else if (viewMode === 'day') {
      const targetDate = selectedDate 
        ? new Date(selectedDate.year, selectedDate.month, selectedDate.day)
        : today;
      const dateStr = targetDate.toISOString().split('T')[0];
      const filtered = schedules.filter(s => s.date === dateStr);
      setFilteredSchedules(filtered);
    }
  };

  const handleClientSelect = (clientId, isRecurring = false) => {
    const client = clients.find(c => c._id === clientId);
    if (client && client.addresses && client.addresses.length > 0) {
      setSelectedClientAddresses(client.addresses);
      if (isRecurring) {
        setRecurringData({ ...recurringData, client_id: clientId, address: '' });
      } else {
        setFormData({ ...formData, client_id: clientId, address: '' });
      }
    } else {
      setSelectedClientAddresses([]);
      if (isRecurring) {
        setRecurringData({ ...recurringData, client_id: clientId, address: '' });
      } else {
        setFormData({ ...formData, client_id: clientId, address: '' });
      }
    }
  };

  const handleAddressSelect = (address, isRecurring = false) => {
    const fullAddress = `${address.street} - ${address.neighborhood} - ${address.city}`;
    if (isRecurring) {
      setRecurringData({ ...recurringData, address: fullAddress });
    } else {
      setFormData({ ...formData, address: fullAddress });
    }
  };

  const handleCreateSchedule = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/schedules', formData);
      setShowNewModal(false);
      resetForm();
      await loadSchedules();
      showNotification('✅ Agendamento criado com sucesso!');
    } catch (error) {
      if (error.response?.status === 409) {
        showNotification('❌ ' + error.response.data.error, 'error');
      } else {
        showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRecurring = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const response = await api.post('/schedules/recurring', recurringData);
      setShowRecurringModal(false);
      resetRecurringForm();
      await loadSchedules();
      const skipped = response.data.skipped || 0;
      showNotification(`✅ ${response.data.total_generated} agendamento(s) criado(s)!` +
        (skipped > 0 ? ` ${skipped} dia(s) já tinham agendamento e foram pulados.` : ''));
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReplaceEmployee = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // A troca é feita no servidor: vale para todos os agendamentos futuros,
      // em qualquer mês (não só o mês aberto na tela). Passados/concluídos não mudam.
      const isOneDay = replaceData.mode === 'one_day';
      const payload = {
        old_employee_id: replaceData.old_employee_id,
        new_employee_id: replaceData.new_employee_id,
        mode: isOneDay ? 'one_day' : 'permanent',
      };
      if (isOneDay) {
        payload.date = replaceData.date || todayBR();
        payload.reason = replaceData.reason || 'Falta/imprevisto';
      }
      if (replaceData.client_id) payload.client_id = replaceData.client_id;
      if (replaceData.client_id && replaceData.address) payload.address = replaceData.address;

      const response = await api.post('/schedules/replace-employee', payload);
      const dayLabel = isOneDay ? new Date(payload.date + 'T12:00:00').toLocaleDateString('pt-BR') : '';
      showNotification(isOneDay
        ? `✅ Substituição só no dia ${dayLabel}: ${response.data.updated_schedules} agendamento(s) atualizado(s)!`
        : `✅ Substituição permanente: ${response.data.updated_schedules} agendamento(s) atualizado(s) de hoje em diante!`);

      setShowReplaceModal(false);
      setReplaceData({ ...EMPTY_REPLACE });
      setSelectedClientAddresses([]);
      await loadSchedules();
    } catch (error) {
      showNotification('❌ ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateRecurrenceDays = async (e) => {
    e.preventDefault();
    if (recurrenceEditData.new_days.length === 0) {
      showNotification('❌ Selecione pelo menos um dia', 'error');
      return;
    }
    setSaving(true);
    try {
      const response = await api.post('/schedules/update-recurrence-days', recurrenceEditData);
      setShowRecurrenceEditModal(false);
      setRecurrenceEditData({ client_id: '', address: '', old_days: [], new_days: [] });
      await loadSchedules();
      showNotification(`✅ ${response.data.created} agendamentos criados nos novos dias!`);
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally { setSaving(false); }
  };

  const openQuickReplace = (schedule) => {
    const currentEmployeeName = schedule.employee_names?.join(', ') || 
      (schedule.employee_details && schedule.employee_details.length > 0 
        ? schedule.employee_details.map(e => e.name).join(', ') 
        : 'Não informado');
    setQuickReplaceData({
      schedule_id: schedule._id,
      client_name: schedule.client_name || 'Não informado',
      address: schedule.address || 'Endereço não informado',
      date: schedule.date || '',
      old_employee_id: schedule.employee_ids?.[0] || '',
      old_employee_name: currentEmployeeName,
      new_employee_id: '',
    });
    setShowQuickReplaceModal(true);
  };

  const handleQuickReplace = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const newEmployeeIds = [quickReplaceData.new_employee_id];
      await api.put(`/schedules/${quickReplaceData.schedule_id}`, { employee_ids: newEmployeeIds });
      setShowQuickReplaceModal(false);
      await loadSchedules();
      showNotification('✅ Funcionário substituído com sucesso!');
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/schedules/${statusData.schedule_id}/status`, { status: statusData.status });
      setShowStatusModal(false);
      await loadSchedules();
      showNotification('✅ Status alterado com sucesso!');
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (scheduleId, clientName) => {
    if (confirm(`Tem certeza que deseja excluir o agendamento de ${clientName}?`)) {
      setSaving(true);
      try {
        await api.delete(`/schedules/${scheduleId}`);
        await loadSchedules();
        showNotification('✅ Agendamento excluído!');
      } catch (error) {
        showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
      } finally {
        setSaving(false);
      }
    }
  };

  const openEditModal = (schedule) => {
    setEditingSchedule({ ...schedule });
    setShowEditModal(true);
  };

  const handleUpdateSchedule = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/schedules/${editingSchedule._id}`, {
        date: editingSchedule.date,
        start_time: editingSchedule.start_time,
        end_time: editingSchedule.end_time,
        service: editingSchedule.service,
        address: editingSchedule.address,
        notes: editingSchedule.notes,
        employee_ids: editingSchedule.employee_ids
      });
      setShowEditModal(false);
      await loadSchedules();
      showNotification('✅ Agendamento atualizado!');
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEndServiceModal = () => {
    setEndServiceData({ client_id: '', addresses: [], end_date: todayBR() });
    setEndServiceAddresses([]);
    setShowDeleteLoteModal(true);
  };

  const toggleEndServiceAddress = (addr) => {
    const list = endServiceData.addresses;
    setEndServiceData({
      ...endServiceData,
      addresses: list.includes(addr) ? list.filter(a => a !== addr) : [...list, addr],
    });
  };

  // Encerrar atendimento: marca como "encerrado" (não apaga) os agendamentos
  // do cliente nos endereços escolhidos, a partir da data escolhida.
  const handleEndService = async () => {
    if (!endServiceData.client_id) return;
    if (endServiceAddresses.length > 0 && endServiceData.addresses.length === 0) {
      showNotification('❌ Marque pelo menos um endereço', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        client_id: endServiceData.client_id,
        addresses: endServiceData.addresses,
        end_date: endServiceData.end_date || todayBR(),
      };
      const preview = await api.post('/schedules/end-service', { ...payload, preview: true });
      const count = preview.data.count;
      const dayLabel = new Date(payload.end_date + 'T12:00:00').toLocaleDateString('pt-BR');
      if (count === 0) {
        showNotification('❌ Nenhum agendamento futuro encontrado para este cliente/endereço.', 'error');
        return;
      }
      const clientName = clients.find(c => c._id === payload.client_id)?.name || 'este cliente';
      const where = payload.addresses.length > 0 ? `\nEndereço(s): ${payload.addresses.map(a => a.split(' - ')[0]).join(', ')}` : '\nTodos os endereços';
      if (!confirm(`Encerrar atendimento de ${clientName}?${where}\n\n${count} agendamento(s) a partir de ${dayLabel} ficarão marcados como "Encerrado".\nOs agendamentos anteriores e os outros endereços não serão alterados.`)) {
        return;
      }
      const response = await api.post('/schedules/end-service', payload);
      setShowDeleteLoteModal(false);
      await loadSchedules();
      showNotification(`✅ ${response.data.message}`);
    } catch (error) {
      showNotification('❌ ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setFormData({
      client_id: '', employee_ids: [], date: '', start_time: '07:00', end_time: '17:00',
      service: 'Limpeza Comercial', address: '', notes: '',
    });
    setSelectedClientAddresses([]);
  };

  const resetRecurringForm = () => {
    setRecurringData({
      client_id: '', employee_ids: [], start_date: '', end_date: '',
      frequency: 'semanal', days_of_week: [], start_time: '07:00', end_time: '17:00',
      service: 'Limpeza Comercial', address: '', notes: '',
    });
    setSelectedClientAddresses([]);
  };

  const toggleEmployee = (empId) => {
    const ids = [...formData.employee_ids];
    if (ids.includes(empId)) {
      setFormData({ ...formData, employee_ids: ids.filter(id => id !== empId) });
    } else {
      setFormData({ ...formData, employee_ids: [...ids, empId] });
    }
  };

  const toggleRecurringEmployee = (empId) => {
    const ids = [...recurringData.employee_ids];
    if (ids.includes(empId)) {
      setRecurringData({ ...recurringData, employee_ids: ids.filter(id => id !== empId) });
    } else {
      setRecurringData({ ...recurringData, employee_ids: [...ids, empId] });
    }
  };

  const toggleDayOfWeek = (day) => {
    const days = [...recurringData.days_of_week];
    if (days.includes(day)) {
      setRecurringData({ ...recurringData, days_of_week: days.filter(d => d !== day) });
    } else {
      setRecurringData({ ...recurringData, days_of_week: [...days, day] });
    }
  };

  const toggleSelectSchedule = (scheduleId) => {
    const ids = [...selectedSchedules];
    if (ids.includes(scheduleId)) {
      setSelectedSchedules(ids.filter(id => id !== scheduleId));
    } else {
      setSelectedSchedules([...ids, scheduleId]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedSchedules.length === filteredSchedules.length && filteredSchedules.length > 0) {
      setSelectedSchedules([]);
    } else {
      setSelectedSchedules(filteredSchedules.map(s => s._id));
    }
  };

  const handleBulkStatusChange = async (e) => {
    e.preventDefault();
    if (!bulkStatus || selectedSchedules.length === 0) return;
    setSaving(true);
    try {
      for (const id of selectedSchedules) {
        await api.patch(`/schedules/${id}/status`, { status: bulkStatus });
      }
      setShowBulkStatusModal(false);
      setBulkStatus('');
      setSelectedSchedules([]);
      await loadSchedules();
      const label = STATUS_OPTIONS.find(s => s.value === bulkStatus)?.label || bulkStatus;
      showNotification(`✅ ${selectedSchedules.length} agendamentos atualizados para "${label}"!`);
    } catch (error) {
      showNotification('❌ Erro: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setSaving(false);
    }
  };

  const getDaysInMonth = () => {
    const year = currentYear;
    const month = currentMonth;
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const days = [];
    const prevMonthDays = new Date(year, month, 0).getDate();
    for (let i = firstDay - 1; i >= 0; i--) {
      days.push({ day: prevMonthDays - i, month: month - 1, year: month === 0 ? year - 1 : year, isOtherMonth: true });
    }
    for (let i = 1; i <= daysInMonth; i++) {
      days.push({ day: i, month: month, year: year, isOtherMonth: false });
    }
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= remainingDays; i++) {
      days.push({ day: i, month: month + 1, year: month === 11 ? year + 1 : year, isOtherMonth: true });
    }
    return days;
  };

  const getSchedulesForDate = (day, month, year) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return schedules.filter(s => s.date === dateStr);
  };

  const getStatusColor = (status) => {
    const colors = {
      pendente: '#EAB308', confirmado: '#22C55E', em_andamento: '#3B82F6',
      concluido: '#10B981', concluido_ressalva: '#F59E0B',
      cancelado_cliente: '#EF4444', funcionario_faltou: '#DC2626',
      encerrado: '#9CA3AF',
    };
    return colors[status] || '#6B7280';
  };

  const changeMonth = (delta) => {
    setCurrentDate(new Date(currentYear, currentMonth + delta, 1));
    setSelectedDate(null);
  };

  const today = new Date();
  const isToday = (day, month, year) => {
    return day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {notification && (
        <div className={`fixed top-4 right-4 z-50 animate-slide-in-right p-4 rounded-xl shadow-lg ${notification.type === 'error' ? 'bg-danger text-white' : 'bg-success text-white'}`}>
          <div className="flex items-center gap-2">
            {notification.type === 'error' ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
            <p className="text-sm font-medium">{notification.message}</p>
            <button onClick={() => setNotification(null)}><X className="w-4 h-4" /></button>
          </div>
        </div>
      )}
      {saving && (
        <div className="fixed inset-0 bg-black/20 z-40 flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 shadow-strong flex items-center gap-3">
            <div className="w-6 h-6 border-2 border-primary-200 border-t-primary-800 rounded-full animate-spin" />
            <p className="text-sm font-medium text-gray-700">Processando...</p>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Agenda</h1>
          <p className="text-gray-500 mt-1">Gerencie todos os agendamentos da sua equipe</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setShowNewModal(true)} className="btn-primary flex items-center gap-2 h-10 whitespace-nowrap">
            <Plus className="w-4 h-4 flex-shrink-0" /> Novo Agendamento
          </button>
          <button onClick={() => setShowRecurringModal(true)} className="btn-success flex items-center gap-2 h-10 whitespace-nowrap">
            <Repeat className="w-4 h-4 flex-shrink-0" /> Agenda Recorrente
          </button>
          <button onClick={() => { setSelectedClientAddresses([]); setReplaceData({ ...EMPTY_REPLACE, date: todayBR() }); setShowReplaceModal(true); }} 
            className="bg-warning text-white px-4 h-10 rounded-xl font-medium hover:bg-amber-600 shadow-soft flex items-center gap-2 whitespace-nowrap transition-all duration-200">
            <UserCheck className="w-4 h-4 flex-shrink-0" /> Substituir Func.
          </button>
          <button onClick={() => setShowRecurrenceEditModal(true)} 
            className="bg-teal-600 text-white px-4 h-10 rounded-xl font-medium hover:bg-teal-700 shadow-soft flex items-center gap-2 whitespace-nowrap transition-all duration-200">
            <Edit3 className="w-4 h-4 flex-shrink-0" /> Alterar Dias de Atend.
          </button>
          <button onClick={openEndServiceModal} 
            className="bg-danger text-white px-4 h-10 rounded-xl font-medium hover:bg-red-600 shadow-soft flex items-center gap-2 whitespace-nowrap transition-all duration-200">
            <Ban className="w-4 h-4 flex-shrink-0" /> Encerrar Atendimento
          </button>
          {selectedSchedules.length > 0 && (
            <button onClick={() => setShowBulkStatusModal(true)} 
              className="bg-purple-600 text-white px-4 h-10 rounded-xl font-medium hover:bg-purple-700 shadow-soft flex items-center gap-2 whitespace-nowrap transition-all duration-200">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> Atualizar ({selectedSchedules.length})
            </button>
          )}
        </div>
      </div>

      {/* NAVEGAÇÃO */}
      <div className="card-premium p-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => { setCurrentDate(new Date()); loadSchedules(); }} className="btn-secondary text-sm py-1.5">Hoje</button>
            <div className="flex items-center gap-1">
              <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-gray-100 rounded-lg"><ChevronLeft className="w-5 h-5" /></button>
              <h2 className="text-xl font-bold text-gray-900 min-w-[200px] text-center">{MONTHS[currentMonth]} {currentYear}</h2>
              <button onClick={() => changeMonth(1)} className="p-2 hover:bg-gray-100 rounded-lg"><ChevronRight className="w-5 h-5" /></button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadSchedules} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Atualizar</button>
            <div className="flex bg-gray-100 rounded-xl p-1">
              {[{ key: 'month', label: 'Mês' }, { key: 'week', label: 'Semana' }, { key: 'day', label: 'Dia' }].map(mode => (
                <button key={mode.key} onClick={() => { setViewMode(mode.key); if (mode.key === 'day' && !selectedDate) setSelectedDate({ day: today.getDate(), month: today.getMonth(), year: today.getFullYear() }); }}
                  className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${viewMode === mode.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{mode.label}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* CALENDÁRIO */}
      {viewMode === 'month' && (
        <div className="card-premium overflow-hidden">
          <div className="grid grid-cols-7 border-b border-gray-100">
            {WEEKDAYS.map(day => <div key={day} className="p-3 text-center"><span className="text-xs font-semibold text-gray-500 uppercase">{day}</span></div>)}
          </div>
          <div className="grid grid-cols-7">
            {getDaysInMonth().map((dateObj, index) => {
              const dateSchedules = getSchedulesForDate(dateObj.day, dateObj.month, dateObj.year);
              return (
                <div key={index} onClick={() => { setSelectedDate(dateObj); setViewMode('day'); }}
                  className={`min-h-[100px] p-2 border-b border-r border-gray-50 cursor-pointer hover:bg-gray-50/50 relative ${!dateObj.isOtherMonth ? '' : 'opacity-40'} ${isToday(dateObj.day, dateObj.month, dateObj.year) ? 'bg-primary-50 border-2 border-primary-800' : ''}`}>
                  <span className={`text-sm font-medium mb-1 inline-block ${isToday(dateObj.day, dateObj.month, dateObj.year) ? 'bg-primary-800 text-white w-7 h-7 rounded-full flex items-center justify-center' : 'text-gray-700'}`}>{dateObj.day}</span>
                  <div className="space-y-0.5">
                    {dateSchedules.slice(0, 3).map((schedule, idx) => (
                      <div key={idx} className="text-xs p-1 rounded bg-gray-50 border-l-2 truncate" style={{ borderLeftColor: getStatusColor(schedule.status) }}>
                        <span className="font-medium">{schedule.start_time}</span> <span className="text-gray-500">{schedule.client_name}</span>
                      </div>
                    ))}
                    {dateSchedules.length > 3 && <p className="text-xs text-primary-800 font-medium">+{dateSchedules.length - 3} mais</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LISTA SEMANA/DIA */}
      {(viewMode === 'week' || viewMode === 'day') && (
        <div className="card-premium p-6">
          <div className="flex items-center gap-4">
            <h3 className="text-lg font-bold text-gray-900">{viewMode === 'week' ? 'Agendamentos da Semana' : `Agendamentos do dia ${selectedDate?.day || today.getDate()}`}</h3>
            {filteredSchedules.length > 0 && (
              <button onClick={toggleSelectAll} className="text-xs text-primary-800 hover:text-primary-900 font-medium flex items-center gap-1">
                {selectedSchedules.length === filteredSchedules.length ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                {selectedSchedules.length === filteredSchedules.length ? 'Desmarcar Todos' : 'Selecionar Todos'}
              </button>
            )}
          </div>
          <div className="flex items-center justify-between mb-4">
            <button onClick={loadSchedules} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5"><RefreshCw className="w-3.5 h-3.5" /> Atualizar</button>
          </div>
          {loading ? (
            <div className="text-center py-12"><div className="w-10 h-10 border-4 border-primary-200 border-t-primary-800 rounded-full animate-spin mx-auto mb-3" /><p className="text-gray-500">Carregando...</p></div>
          ) : filteredSchedules.length > 0 ? (
            <div className="space-y-3">
              {filteredSchedules.map((schedule, idx) => (
                <div key={idx} className={`p-4 border rounded-xl hover:shadow-soft transition-all ${selectedSchedules.includes(schedule._id) ? 'border-purple-400 bg-purple-50/30' : 'border-gray-100'}`}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={selectedSchedules.includes(schedule._id)} onChange={() => toggleSelectSchedule(schedule._id)} onClick={(e) => e.stopPropagation()} className="rounded w-4 h-4 text-purple-600 focus:ring-purple-500" />
                      <div className="w-10 h-10 bg-primary-50 rounded-xl flex items-center justify-center"><Clock className="w-5 h-5 text-primary-800" /></div>
                      <div><p className="font-semibold text-gray-900">{schedule.client_name}</p><p className="text-sm text-gray-500">{schedule.date ? new Date(schedule.date + 'T12:00:00').toLocaleDateString('pt-BR') : ''} • {schedule.start_time} - {schedule.end_time}</p></div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={schedule.status} />
                      <button onClick={() => { setStatusData({ schedule_id: schedule._id, status: schedule.status }); setShowStatusModal(true); }} className="p-1.5 hover:bg-gray-100 rounded-lg" title="Alterar status"><RefreshCw className="w-4 h-4 text-gray-400" /></button>
                      <button onClick={() => openEditModal(schedule)} className="p-1.5 hover:bg-blue-50 rounded-lg" title="Editar agendamento"><Edit3 className="w-4 h-4 text-gray-400 hover:text-blue-600" /></button>
                      <button onClick={() => openQuickReplace(schedule)} className="p-1.5 hover:bg-amber-50 rounded-lg" title="Substituir funcionário"><UserCheck className="w-4 h-4 text-gray-400 hover:text-warning" /></button>
                      <button onClick={() => handleDeleteSchedule(schedule._id, schedule.client_name)} className="p-1.5 hover:bg-gray-100 rounded-lg" title="Excluir"><Trash2 className="w-4 h-4 text-gray-400 hover:text-danger" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm ml-12">
                    <div className="flex items-center gap-2 text-gray-600"><Building2 className="w-4 h-4 text-gray-400" /><span>{schedule.service}</span></div>
                    <div className="flex items-center gap-2 text-gray-600"><MapPin className="w-4 h-4 text-gray-400" /><span className="truncate">{schedule.address || 'Sem endereço'}</span></div>
                    <div className="flex items-center gap-2 text-gray-600"><Users className="w-4 h-4 text-gray-400" /><span>{schedule.employee_names?.join(', ') || 'Não informado'}</span></div>
                    <div className="flex items-center gap-2 text-gray-600"><Phone className="w-4 h-4 text-gray-400" /><span>{schedule.client_phone || 'Não informado'}</span></div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12"><Calendar className="w-12 h-12 text-gray-300 mx-auto mb-3" /><p className="text-gray-500">Nenhum agendamento neste período</p></div>
          )}
        </div>
      )}

      {/* BOTÃO FIXO - PORTAL DE CONTAS */}
      <a href="http://contas.casaeclean.com.br/" target="_blank" rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 bg-indigo-600 text-white p-4 rounded-full shadow-lg hover:bg-indigo-700 transition-all duration-200 hover:scale-110 group" title="Portal de Contas">
        <ExternalLink className="w-6 h-6" />
        <span className="absolute right-full mr-3 top-1/2 -translate-y-1/2 bg-gray-900 text-white text-sm px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">Portal de Contas</span>
      </a>

      {/* MODAL NOVO AGENDAMENTO */}
      <Modal isOpen={showNewModal} onClose={() => { setShowNewModal(false); resetForm(); }} title="Novo Agendamento" size="lg">
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <div><label className="label-premium">Cliente *</label><select value={formData.client_id} onChange={(e) => handleClientSelect(e.target.value)} className="select-premium" required><option value="">Selecionar cliente...</option>{clients.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          {selectedClientAddresses.length > 0 && (<div><label className="label-premium">Endereço *</label><div className="space-y-2 max-h-48 overflow-y-auto">{selectedClientAddresses.map((addr, idx) => (<label key={idx} className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 ${formData.address === `${addr.street} - ${addr.neighborhood} - ${addr.city}` ? 'border-primary-500 bg-primary-50' : 'border-gray-200'}`}><input type="radio" name="address" checked={formData.address === `${addr.street} - ${addr.neighborhood} - ${addr.city}`} onChange={() => handleAddressSelect(addr)} className="mt-0.5" /><div className="flex-1"><p className="text-sm font-medium text-gray-900">{addr.street}</p><p className="text-xs text-gray-500">{addr.neighborhood} - {addr.city}</p></div></label>))}</div></div>)}
          <div className="grid grid-cols-3 gap-4"><div><label className="label-premium">Data *</label><input type="date" value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Início *</label><input type="time" value={formData.start_time} onChange={(e) => setFormData({...formData, start_time: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Fim *</label><input type="time" value={formData.end_time} onChange={(e) => setFormData({...formData, end_time: e.target.value})} className="input-premium" required /></div></div>
          <div><label className="label-premium">Serviço *</label><select value={formData.service} onChange={(e) => setFormData({...formData, service: e.target.value})} className="select-premium" required>{SERVICE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></div>
          <div><label className="label-premium">Funcionários *</label><div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-40 overflow-y-auto">{employees.map(emp => (<label key={emp._id} className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50"><input type="checkbox" checked={formData.employee_ids.includes(emp._id)} onChange={() => toggleEmployee(emp._id)} className="rounded" /><span className="text-sm">{emp.name}</span></label>))}</div></div>
          <div><label className="label-premium">Observações</label><textarea value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} className="textarea-premium" rows={2} /></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => { setShowNewModal(false); resetForm(); }} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="btn-primary">{saving ? 'Salvando...' : 'Criar Agendamento'}</button></div>
        </form>
      </Modal>

      {/* MODAL AGENDA RECORRENTE */}
      <Modal isOpen={showRecurringModal} onClose={() => { setShowRecurringModal(false); resetRecurringForm(); }} title="Agenda Recorrente" size="lg">
        <form onSubmit={handleCreateRecurring} className="space-y-4">
          <div><label className="label-premium">Cliente *</label><select value={recurringData.client_id} onChange={(e) => handleClientSelect(e.target.value, true)} className="select-premium" required><option value="">Selecionar cliente...</option>{clients.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          {selectedClientAddresses.length > 0 && (<div><label className="label-premium">Endereço *</label><div className="space-y-2 max-h-48 overflow-y-auto">{selectedClientAddresses.map((addr, idx) => (<label key={idx} className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 ${recurringData.address === `${addr.street} - ${addr.neighborhood} - ${addr.city}` ? 'border-primary-500 bg-primary-50' : 'border-gray-200'}`}><input type="radio" name="rec_addr" checked={recurringData.address === `${addr.street} - ${addr.neighborhood} - ${addr.city}`} onChange={() => handleAddressSelect(addr, true)} className="mt-0.5" /><div className="flex-1"><p className="text-sm font-medium text-gray-900">{addr.street}</p><p className="text-xs text-gray-500">{addr.neighborhood} - {addr.city}</p></div></label>))}</div></div>)}
          <div className="grid grid-cols-2 gap-4"><div><label className="label-premium">Data Início *</label><input type="date" value={recurringData.start_date} onChange={(e) => setRecurringData({...recurringData, start_date: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Data Fim *</label><input type="date" value={recurringData.end_date} onChange={(e) => setRecurringData({...recurringData, end_date: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Início *</label><input type="time" value={recurringData.start_time} onChange={(e) => setRecurringData({...recurringData, start_time: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Fim *</label><input type="time" value={recurringData.end_time} onChange={(e) => setRecurringData({...recurringData, end_time: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Serviço *</label><select value={recurringData.service} onChange={(e) => setRecurringData({...recurringData, service: e.target.value})} className="select-premium" required>{SERVICE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></div><div><label className="label-premium">Frequência *</label><select value={recurringData.frequency} onChange={(e) => setRecurringData({...recurringData, frequency: e.target.value})} className="select-premium" required><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option></select></div></div>
          <div><label className="label-premium">Dias da Semana *</label><div className="grid grid-cols-7 gap-2">{WEEKDAYS.map(day => <label key={day} className="flex items-center justify-center gap-1 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50"><input type="checkbox" checked={recurringData.days_of_week.includes(day)} onChange={() => toggleDayOfWeek(day)} className="rounded" /><span className="text-xs">{day}</span></label>)}</div></div>
          <div><label className="label-premium">Funcionários *</label><div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-40 overflow-y-auto">{employees.map(emp => <label key={emp._id} className="flex items-center gap-2 p-2 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50"><input type="checkbox" checked={recurringData.employee_ids.includes(emp._id)} onChange={() => toggleRecurringEmployee(emp._id)} className="rounded" /><span className="text-sm">{emp.name}</span></label>)}</div></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => { setShowRecurringModal(false); resetRecurringForm(); }} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="btn-success">{saving ? 'Gerando...' : 'Gerar Agendamentos'}</button></div>
        </form>
      </Modal>

      {/* MODAL SUBSTITUIR LOTE */}
      <Modal isOpen={showReplaceModal} onClose={() => { setShowReplaceModal(false); setSelectedClientAddresses([]); }} title="Substituir Funcionário" size="lg">
        <form onSubmit={handleReplaceEmployee} className="space-y-4">
          <div><label className="label-premium">Tipo de substituição *</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 ${replaceData.mode === 'one_day' ? 'border-warning bg-amber-50' : 'border-gray-200'}`}>
                <input type="radio" name="replace_mode" checked={replaceData.mode === 'one_day'} onChange={() => setReplaceData({...replaceData, mode: 'one_day', date: replaceData.date || todayBR()})} className="mt-0.5" />
                <div><p className="text-sm font-medium text-gray-900">Só um dia</p><p className="text-xs text-gray-500">Falta ou imprevisto. Volta ao normal no dia seguinte.</p></div>
              </label>
              <label className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 ${replaceData.mode === 'permanent' ? 'border-warning bg-amber-50' : 'border-gray-200'}`}>
                <input type="radio" name="replace_mode" checked={replaceData.mode === 'permanent'} onChange={() => setReplaceData({...replaceData, mode: 'permanent'})} className="mt-0.5" />
                <div><p className="text-sm font-medium text-gray-900">Permanente</p><p className="text-xs text-gray-500">De hoje em diante, em todos os meses.</p></div>
              </label>
            </div>
          </div>
          {replaceData.mode === 'one_day' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className="label-premium">Dia *</label><input type="date" value={replaceData.date || todayBR()} min={todayBR()} onChange={(e) => setReplaceData({...replaceData, date: e.target.value})} className="input-premium" required /></div>
              <div><label className="label-premium">Motivo</label><select value={replaceData.reason} onChange={(e) => setReplaceData({...replaceData, reason: e.target.value})} className="select-premium"><option value="">Falta/imprevisto</option><option value="Falta do funcionário">Falta do funcionário</option><option value="Atestado médico">Atestado médico</option><option value="Folga">Folga</option><option value="Outro">Outro</option></select></div>
            </div>
          )}
          <div><label className="label-premium">Empresa/Cliente (opcional)</label><select value={replaceData.client_id} onChange={(e) => { const clientId = e.target.value; setReplaceData({...replaceData, client_id: clientId, address: ''}); if (clientId) { const client = clients.find(c => c._id === clientId); setSelectedClientAddresses(client?.addresses?.length > 0 ? client.addresses : []); } else { setSelectedClientAddresses([]); }}} className="select-premium"><option value="">Todos os clientes</option>{clients.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          {selectedClientAddresses.length > 0 && replaceData.client_id && <div><label className="label-premium">Endereço (opcional)</label><select value={replaceData.address} onChange={(e) => setReplaceData({...replaceData, address: e.target.value})} className="select-premium"><option value="">Todos</option>{selectedClientAddresses.map((addr, idx) => <option key={idx} value={`${addr.street} - ${addr.neighborhood} - ${addr.city}`}>{addr.street}</option>)}</select></div>}
          <div className="grid grid-cols-2 gap-4"><div><label className="label-premium">Func. Atual *</label><select value={replaceData.old_employee_id} onChange={(e) => setReplaceData({...replaceData, old_employee_id: e.target.value})} className="select-premium" required><option value="">Selecionar...</option>{employees.map(emp => <option key={emp._id} value={emp._id}>{emp.name}</option>)}</select></div><div><label className="label-premium">Novo Func. *</label><select value={replaceData.new_employee_id} onChange={(e) => setReplaceData({...replaceData, new_employee_id: e.target.value})} className="select-premium" required><option value="">Selecionar...</option>{employees.filter(e => e._id !== replaceData.old_employee_id).map(emp => <option key={emp._id} value={emp._id}>{emp.name}</option>)}</select></div></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => { setShowReplaceModal(false); setSelectedClientAddresses([]); }} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="bg-warning text-white px-6 py-2.5 rounded-xl font-medium hover:bg-amber-600">{saving ? 'Substituindo...' : (replaceData.mode === 'one_day' ? 'Substituir só neste dia' : 'Substituir permanente')}</button></div>
        </form>
      </Modal>

      {/* MODAL ALTERAR DIAS DE ATENDIMENTO */}
      <Modal isOpen={showRecurrenceEditModal} onClose={() => setShowRecurrenceEditModal(false)} title="Alterar Dias de Atendimento" size="lg">
        <form onSubmit={handleUpdateRecurrenceDays} className="space-y-4">
          <div className="bg-teal-50 p-4 rounded-xl text-sm text-teal-800">
            💡 <strong>Alterar Dias de Atendimento:</strong> Recria todos os agendamentos futuros nos novos dias selecionados.
          </div>
          <div><label className="label-premium">Empresa/Cliente *</label><select value={recurrenceEditData.client_id} onChange={(e) => { const clientId = e.target.value; setRecurrenceEditData({...recurrenceEditData, client_id: clientId}); if (clientId) { const client = clients.find(c => c._id === clientId); setSelectedClientAddresses(client?.addresses || []); } }} className="select-premium" required><option value="">Selecionar cliente...</option>{clients.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          {selectedClientAddresses.length > 0 && (<div><label className="label-premium">Endereço</label><select value={recurrenceEditData.address} onChange={(e) => setRecurrenceEditData({...recurrenceEditData, address: e.target.value})} className="select-premium"><option value="">Todos os endereços</option>{selectedClientAddresses.map((addr, idx) => (<option key={idx} value={addr.street}>{addr.street}</option>))}</select></div>)}
          <div><label className="label-premium">Novos Dias de Atendimento *</label><div className="grid grid-cols-7 gap-2">{WEEKDAYS.map(day => (<button key={day} type="button" onClick={() => { const days = [...recurrenceEditData.new_days]; if (days.includes(day)) { setRecurrenceEditData({...recurrenceEditData, new_days: days.filter(d => d !== day)}); } else { setRecurrenceEditData({...recurrenceEditData, new_days: [...days, day]}); } }} className={`px-2 py-2 text-xs rounded-lg border transition-all ${recurrenceEditData.new_days.includes(day) ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-600 border-gray-200'}`}>{day}</button>))}</div></div>
          <div className="bg-teal-50 p-3 rounded-xl text-xs text-teal-700">⚠️ Todos os agendamentos futuros serão recriados nos novos dias selecionados.</div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowRecurrenceEditModal(false)} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="bg-teal-600 text-white px-6 py-2.5 rounded-xl font-medium hover:bg-teal-700">{saving ? 'Alterando...' : 'Alterar Dias'}</button></div>
        </form>
      </Modal>

      {/* MODAL SUBSTITUIÇÃO RÁPIDA */}
      <Modal isOpen={showQuickReplaceModal} onClose={() => setShowQuickReplaceModal(false)} title="Substituir Funcionário" size="sm">
        <form onSubmit={handleQuickReplace} className="space-y-4">
          <div className="bg-gray-50 p-4 rounded-xl space-y-3"><div className="flex items-center gap-2 text-sm"><Building2 className="w-4 h-4 text-gray-400 flex-shrink-0" /><span className="font-medium text-gray-900">{quickReplaceData.client_name}</span></div><div className="flex items-center gap-2 text-sm"><Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" /><span className="text-gray-700">{quickReplaceData.date ? new Date(quickReplaceData.date + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : 'Data não informada'}</span></div><div className="flex items-start gap-2 text-sm"><MapPin className="w-4 h-4 text-gray-400 flex-shrink-0 mt-0.5" /><span className="text-gray-700">{quickReplaceData.address || 'Endereço não informado'}</span></div><div className="flex items-center gap-2 text-sm border-t border-gray-200 pt-2"><Users className="w-4 h-4 text-gray-400 flex-shrink-0" /><div><span className="text-xs text-gray-500 block">Funcionário Atual</span><span className="font-medium text-gray-900">{quickReplaceData.old_employee_name}</span></div></div></div>
          <div><label className="label-premium">Substituir por *</label><select value={quickReplaceData.new_employee_id} onChange={(e) => setQuickReplaceData({...quickReplaceData, new_employee_id: e.target.value})} className="select-premium" required><option value="">Selecionar...</option>{employees.filter(e => e._id !== quickReplaceData.old_employee_id).map(emp => <option key={emp._id} value={emp._id}>{emp.name}</option>)}</select></div>
          <div className="bg-amber-50 p-3 rounded-xl text-xs text-amber-700 flex items-start gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /><span>Substituirá <strong>{quickReplaceData.old_employee_name}</strong> <strong>apenas neste agendamento</strong>.</span></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowQuickReplaceModal(false)} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="bg-warning text-white px-6 py-2.5 rounded-xl font-medium hover:bg-amber-600">{saving ? 'Substituindo...' : 'Substituir'}</button></div>
        </form>
      </Modal>

      {/* MODAL EDITAR AGENDAMENTO */}
      <Modal isOpen={showEditModal} onClose={() => setShowEditModal(false)} title="Editar Agendamento" size="lg">
        {editingSchedule && (<form onSubmit={handleUpdateSchedule} className="space-y-4"><div className="bg-gray-50 p-4 rounded-xl"><p className="text-sm font-medium text-gray-900">{editingSchedule.client_name}</p></div><div className="grid grid-cols-3 gap-4"><div><label className="label-premium">Data *</label><input type="date" value={editingSchedule.date || ''} onChange={(e) => setEditingSchedule({...editingSchedule, date: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Início *</label><input type="time" value={editingSchedule.start_time || ''} onChange={(e) => setEditingSchedule({...editingSchedule, start_time: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Fim *</label><input type="time" value={editingSchedule.end_time || ''} onChange={(e) => setEditingSchedule({...editingSchedule, end_time: e.target.value})} className="input-premium" required /></div></div><div><label className="label-premium">Serviço *</label><select value={editingSchedule.service || ''} onChange={(e) => setEditingSchedule({...editingSchedule, service: e.target.value})} className="select-premium" required>{SERVICE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></div><div><label className="label-premium">Endereço *</label><input type="text" value={editingSchedule.address || ''} onChange={(e) => setEditingSchedule({...editingSchedule, address: e.target.value})} className="input-premium" required /></div><div><label className="label-premium">Observações</label><textarea value={editingSchedule.notes || ''} onChange={(e) => setEditingSchedule({...editingSchedule, notes: e.target.value})} className="textarea-premium" rows={2} /></div><div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowEditModal(false)} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="btn-primary">{saving ? 'Salvando...' : 'Salvar Alterações'}</button></div></form>)}
      </Modal>

      {/* MODAL ENCERRAR ATENDIMENTO */}
      <Modal isOpen={showDeleteLoteModal} onClose={() => setShowDeleteLoteModal(false)} title="Encerrar Atendimento" size="md">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Encerra o atendimento do cliente nos endereços escolhidos, a partir da data escolhida. Os agendamentos <strong>não são apagados</strong>: ficam registrados como "Encerrado".</p>
          <div><label className="label-premium">Cliente *</label>
            <select value={endServiceData.client_id} onChange={(e) => { const clientId = e.target.value; const client = clients.find(c => c._id === clientId); setEndServiceAddresses(client?.addresses?.length > 0 ? client.addresses : []); setEndServiceData({ ...endServiceData, client_id: clientId, addresses: [] }); }} className="select-premium" required>
              <option value="">Selecionar cliente...</option>{clients.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </div>
          {endServiceAddresses.length > 0 && (
            <div><label className="label-premium">Endereço(s) a encerrar *</label>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {endServiceAddresses.map((addr, idx) => { const value = fullAddress(addr); const checked = endServiceData.addresses.includes(value); return (
                  <label key={idx} className={`flex items-start gap-3 p-3 border rounded-xl cursor-pointer hover:bg-gray-50 ${checked ? 'border-danger bg-red-50' : 'border-gray-200'}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleEndServiceAddress(value)} className="mt-0.5 rounded" />
                    <div className="flex-1"><p className="text-sm font-medium text-gray-900">{addr.street}</p><p className="text-xs text-gray-500">{addr.neighborhood} - {addr.city}</p></div>
                  </label>
                ); })}
              </div>
            </div>
          )}
          <div><label className="label-premium">Encerrar a partir de *</label><input type="date" value={endServiceData.end_date} min={todayBR()} onChange={(e) => setEndServiceData({ ...endServiceData, end_date: e.target.value })} className="input-premium" required /></div>
          <div className="bg-amber-50 p-3 rounded-xl text-xs text-amber-700 flex items-start gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /><span>Antes de confirmar, o sistema mostra quantos agendamentos serão encerrados. Os dias anteriores e os outros endereços continuam como estão.</span></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowDeleteLoteModal(false)} className="btn-secondary">Cancelar</button><button onClick={handleEndService} disabled={!endServiceData.client_id || saving} className="bg-danger text-white px-6 py-2.5 rounded-xl font-medium hover:bg-red-600 disabled:opacity-50">{saving ? 'Verificando...' : 'Encerrar Atendimento'}</button></div>
        </div>
      </Modal>

      {/* MODAL ALTERAR STATUS */}
      <Modal isOpen={showStatusModal} onClose={() => setShowStatusModal(false)} title="Alterar Status" size="sm">
        <form onSubmit={handleStatusChange} className="space-y-4"><div><label className="label-premium">Novo Status *</label><select value={statusData.status} onChange={(e) => setStatusData({...statusData, status: e.target.value})} className="select-premium" required><option value="">Selecionar...</option>{STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div><div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowStatusModal(false)} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving} className="btn-primary">{saving ? 'Salvando...' : 'Salvar'}</button></div></form>
      </Modal>

      {/* MODAL ATUALIZAR STATUS EM LOTE */}
      <Modal isOpen={showBulkStatusModal} onClose={() => setShowBulkStatusModal(false)} title="Atualizar Status em Lote" size="sm">
        <form onSubmit={handleBulkStatusChange} className="space-y-4">
          <div className="bg-purple-50 p-4 rounded-xl"><p className="text-sm text-purple-800"><strong>{selectedSchedules.length}</strong> agendamento(s) selecionado(s)</p></div>
          <div><label className="label-premium">Novo Status *</label><select value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} className="select-premium" required><option value="">Selecionar status...</option>{STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
          <div className="flex justify-end gap-3 pt-4 border-t"><button type="button" onClick={() => setShowBulkStatusModal(false)} className="btn-secondary">Cancelar</button><button type="submit" disabled={saving || !bulkStatus} className="bg-purple-600 text-white px-6 py-2.5 rounded-xl font-medium hover:bg-purple-700">{saving ? 'Atualizando...' : `Atualizar ${selectedSchedules.length} agend.`}</button></div>
        </form>
      </Modal>

      {/* Legenda */}
      <div className="card-premium p-4">
        <div className="flex flex-wrap gap-4">
          {[{ color: 'bg-success', label: 'Confirmado' }, { color: 'bg-info', label: 'Em andamento' }, { color: 'bg-warning', label: 'Pendente' }, { color: 'bg-danger', label: 'Cancelado' }].map((item, idx) => (
            <div key={idx} className="flex items-center gap-2"><div className={`w-3 h-3 ${item.color} rounded-full`} /><span className="text-sm text-gray-600">{item.label}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}