export const queueSections = [
  { status: 'needs_review', label: 'Needs review' },
  { status: 'in_progress', label: 'In progress' },
  { status: 'queued', label: 'Queued' },
  { status: 'failed', label: 'Failed' },
  { status: 'cancelled', label: 'Cancelled' },
  { status: 'done', label: 'Completed' },
];

export function groupTasks(tasks) {
  const groups = Object.fromEntries(queueSections.map(({ status }) => [status, []]));
  for (const task of tasks) groups[task.status].unshift(task);
  const active = groups.needs_review.length + groups.in_progress.length + groups.queued.length;
  return { groups, active };
}

export function newlyReviewable(previous, tasks) {
  return previous ? tasks.filter((task) =>
    task.status === 'needs_review' && previous.get(task.id) !== 'needs_review') : [];
}
