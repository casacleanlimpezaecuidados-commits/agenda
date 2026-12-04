import { 
  CheckCircle2, 
  Clock, 
  PlayCircle, 
  XCircle, 
  AlertTriangle,
  UserX,
  CalendarDays,
  Ban
} from 'lucide-react';

const statusConfig = {
  pendente: {
    label: 'Pendente',
    icon: Clock,
    className: 'badge-warning',
  },
  confirmado: {
    label: 'Confirmado',
    icon: CheckCircle2,
    className: 'badge-success',
  },
  em_andamento: {
    label: 'Em Andamento',
    icon: PlayCircle,
    className: 'badge-info animate-pulse',
  },
  concluido: {
    label: 'Concluído',
    icon: CheckCircle2,
    className: 'badge-success',
  },
  feriado: {
    label: 'Feriado',
    icon: CalendarDays,
    className: 'badge-info',
  },
  cancelado_cliente: {
    label: 'Cancelado',
    icon: XCircle,
    className: 'badge-danger',
  },
  funcionario_faltou: {
    label: 'Faltou',
    icon: UserX,
    className: 'badge-danger',
  },
  encerrado: {
    label: 'Encerrado',
    icon: Ban,
    className: 'badge-danger opacity-70',
  },
};

export default function StatusBadge({ status, size = 'sm' }) {
  const config = statusConfig[status] || statusConfig.pendente;
  const Icon = config.icon;

  return (
    <span className={`${config.className} ${size === 'lg' ? 'px-4 py-1.5 text-sm' : ''}`}>
      <Icon className="w-3.5 h-3.5" />
      {config.label}
    </span>
  );
}