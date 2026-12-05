export const SERVICE_STATUS_OPTIONS = [
  { value: 'on_time', label: 'On time' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'departed', label: 'Departed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function formatServiceStatusLabel(serviceStatus) {
  if (!serviceStatus) return 'No live updates';
  if (serviceStatus.status === 'delayed' && serviceStatus.delayMinutes > 0) {
    return `Delayed (+${serviceStatus.delayMinutes} min)`;
  }
  const match = SERVICE_STATUS_OPTIONS.find((option) => option.value === serviceStatus.status);
  return match ? match.label : 'On time';
}

export function serviceStatusBadgeClass(status) {
  if (status === 'delayed') return 'service-badge service-badge-delayed';
  if (status === 'cancelled') return 'service-badge service-badge-cancelled';
  if (status === 'completed') return 'service-badge service-badge-completed';
  return 'service-badge';
}

export function formatUpdatedTimestamp(timestamp) {
  if (!timestamp) return '';
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
