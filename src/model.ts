export type Priority = 'High' | 'Medium' | 'Low'
export type Project = {
  id: string
  name: string
  category: string
  description: string
  deadline: string
  priority: Priority
  color: string
  tint: string
  createdAt: string
}
export type Task = {
  id: string
  title: string
  projectId: string | null
  dueDate: string
  time: string
  priority: Priority
  estimatedMinutes: number | null
  createdAt: string
  completedAt: string | null
}
export type CompletionRecord = { id: string; taskId: string; title: string; projectName: string; completedAt: string }
export type PlanRecord = { id: string; taskId: string; dueDate: string; activeFrom: string; activeUntil: string | null }
export type Workspace = { version: 2; projects: Project[]; tasks: Task[]; completions: CompletionRecord[]; plans: PlanRecord[] }
export type TaskInput = Pick<Task, 'title' | 'projectId' | 'dueDate' | 'time' | 'priority' | 'estimatedMinutes'>
export type ProjectInput = Pick<Project, 'name' | 'category' | 'description' | 'deadline' | 'priority' | 'color' | 'tint'>

export const STORAGE_KEY = 'lifeos.workspace.v2'
export const emptyWorkspace = (): Workspace => ({ version: 2, projects: [], tasks: [], completions: [], plans: [] })
export const localDate = (value: Date | string = new Date()) => {
  const date = typeof value === 'string' ? new Date(value) : value
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
export const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T12:00:00`)
  next.setDate(next.getDate() + days)
  return localDate(next)
}
export const prettyDate = (date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-US', options)
export const prettyTimestamp = (timestamp: string) => new Date(timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const deadlineLabel = (date: string) => {
  const today = localDate()
  if (date === today) return 'Due today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  if (date < today) return `${Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${date}T12:00:00`).getTime()) / 86400000)}d overdue`
  return prettyDate(date)
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const validDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const validTimestamp = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const validPriority = (value: unknown): value is Priority => value === 'High' || value === 'Medium' || value === 'Low'
export function parseWorkspace(raw: string): Workspace {
  const value: unknown = JSON.parse(raw)
  if (!isObject(value) || value.version !== 2 || !Array.isArray(value.projects) || !Array.isArray(value.tasks) || !Array.isArray(value.completions) || !Array.isArray(value.plans)) throw new Error('Unsupported LifeOS data format')
  if (!value.projects.every(project => isObject(project) && typeof project.id === 'string' && typeof project.name === 'string' && typeof project.category === 'string' && typeof project.description === 'string' && validDate(project.deadline) && validPriority(project.priority) && typeof project.color === 'string' && typeof project.tint === 'string' && validTimestamp(project.createdAt))) throw new Error('Invalid project data')
  if (!value.tasks.every(task => isObject(task) && typeof task.id === 'string' && typeof task.title === 'string' && (task.projectId === null || typeof task.projectId === 'string') && validDate(task.dueDate) && typeof task.time === 'string' && validPriority(task.priority) && (task.estimatedMinutes === null || typeof task.estimatedMinutes === 'number') && validTimestamp(task.createdAt) && (task.completedAt === null || validTimestamp(task.completedAt)))) throw new Error('Invalid task data')
  if (!value.completions.every(record => isObject(record) && typeof record.id === 'string' && typeof record.taskId === 'string' && typeof record.title === 'string' && typeof record.projectName === 'string' && validTimestamp(record.completedAt))) throw new Error('Invalid completion data')
  if (!value.plans.every(record => isObject(record) && typeof record.id === 'string' && typeof record.taskId === 'string' && validDate(record.dueDate) && validTimestamp(record.activeFrom) && (record.activeUntil === null || validTimestamp(record.activeUntil)))) throw new Error('Invalid plan data')
  return value as Workspace
}
export function readWorkspace(): { data: Workspace; error: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return { data: raw === null ? emptyWorkspace() : parseWorkspace(raw), error: null }
  } catch {
    return { data: emptyWorkspace(), error: 'Saved LifeOS data could not be read. Editing is paused to protect it.' }
  }
}

export function createTask(data: Workspace, input: TaskInput, at = new Date().toISOString()): Workspace {
  const id = crypto.randomUUID()
  return { ...data, tasks: [...data.tasks, { ...input, title: input.title.trim(), id, createdAt: at, completedAt: null }], plans: [...data.plans, { id: crypto.randomUUID(), taskId: id, dueDate: input.dueDate, activeFrom: at, activeUntil: null }] }
}
export function editTask(data: Workspace, id: string, input: TaskInput, at = new Date().toISOString()): Workspace {
  const current = data.tasks.find(task => task.id === id)
  if (!current) return data
  const plans = current.dueDate === input.dueDate ? data.plans : [
    ...data.plans.map(plan => plan.taskId === id && plan.activeUntil === null ? { ...plan, activeUntil: at } : plan),
    { id: crypto.randomUUID(), taskId: id, dueDate: input.dueDate, activeFrom: at, activeUntil: null },
  ]
  return { ...data, plans, tasks: data.tasks.map(task => task.id === id ? { ...task, ...input, title: input.title.trim() } : task), completions: data.completions.map(record => record.taskId === id ? { ...record, title: input.title.trim(), projectName: data.projects.find(project => project.id === input.projectId)?.name ?? 'No project' } : record) }
}
export function completeTask(data: Workspace, id: string, at = new Date().toISOString()): Workspace {
  const task = data.tasks.find(item => item.id === id)
  if (!task || task.completedAt) return data
  const projectName = data.projects.find(project => project.id === task.projectId)?.name ?? 'No project'
  return { ...data, tasks: data.tasks.map(item => item.id === id ? { ...item, completedAt: at } : item), completions: [...data.completions, { id: crypto.randomUUID(), taskId: id, title: task.title, projectName, completedAt: at }] }
}
export function restoreTask(data: Workspace, id: string): Workspace {
  if (!data.tasks.some(task => task.id === id)) return data
  return { ...data, tasks: data.tasks.map(task => task.id === id ? { ...task, completedAt: null } : task), completions: data.completions.filter(record => record.taskId !== id) }
}
export function deleteTask(data: Workspace, id: string): Workspace {
  return { ...data, tasks: data.tasks.filter(task => task.id !== id), completions: data.completions.filter(record => record.taskId !== id), plans: data.plans.filter(record => record.taskId !== id) }
}
export function createProject(data: Workspace, input: ProjectInput, at = new Date().toISOString()): Workspace {
  return { ...data, projects: [...data.projects, { ...input, name: input.name.trim(), id: crypto.randomUUID(), createdAt: at }] }
}
export function editProject(data: Workspace, id: string, input: ProjectInput): Workspace {
  return { ...data, projects: data.projects.map(project => project.id === id ? { ...project, ...input, name: input.name.trim() } : project) }
}
export function deleteProject(data: Workspace, id: string): Workspace {
  return { ...data, projects: data.projects.filter(project => project.id !== id), tasks: data.tasks.map(task => task.projectId === id ? { ...task, projectId: null } : task) }
}

export function dailyStats(data: Workspace, date: string, now = new Date()) {
  const today = localDate(now)
  const cutoff = date >= today ? now.toISOString() : new Date(`${date}T23:59:59.999`).toISOString()
  const plannedIds = new Set(data.plans.filter(plan => plan.dueDate === date && plan.activeFrom <= cutoff && (plan.activeUntil === null || plan.activeUntil > cutoff)).map(plan => plan.taskId))
  const completedRecords = data.completions.filter(record => localDate(record.completedAt) === date)
  const completedByCutoff = new Set(data.completions.filter(record => record.completedAt <= cutoff).map(record => record.taskId))
  const planned = plannedIds.size
  const completedPlanned = [...plannedIds].filter(id => completedByCutoff.has(id)).length
  const missed = date < today ? planned - completedPlanned : 0
  return { planned, completed: completedRecords.length, completedPlanned, missed, percentage: planned ? Math.round(completedPlanned / planned * 100) : null, completedRecords }
}
