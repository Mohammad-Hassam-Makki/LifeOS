import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completeTask, createProject, createTask, dailyStats, deleteProject, deleteTask,
  editTask, emptyWorkspace, localDate, parseWorkspace, restoreTask,
} from '../src/model.ts'

const instant = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).toISOString()
const taskInput = dueDate => ({ title: 'Write report', projectId: null, dueDate, time: '', priority: 'High', estimatedMinutes: 40 })

test('completion keeps the exact timestamp and updates the planned day', () => {
  let data = createTask(emptyWorkspace(), taskInput('2026-01-02'), instant(2026, 1, 1))
  const id = data.tasks[0].id
  const completedAt = instant(2026, 1, 2, 10)
  data = completeTask(data, id, completedAt)
  assert.equal(data.tasks[0].completedAt, completedAt)
  assert.equal(data.completions[0].completedAt, completedAt)
  assert.equal(localDate(data.completions[0].completedAt), '2026-01-02')
  assert.deepEqual(dailyStats(data, '2026-01-02', new Date(instant(2026, 1, 2, 11))).percentage, 100)
  assert.equal(dailyStats(data, '2026-01-02', new Date(instant(2026, 1, 2, 11))).completed, 1)
})

test('undo restores the task and removes its completion record', () => {
  let data = createTask(emptyWorkspace(), taskInput('2026-01-02'), instant(2026, 1, 1))
  const id = data.tasks[0].id
  data = restoreTask(completeTask(data, id, instant(2026, 1, 2)), id)
  assert.equal(data.tasks[0].completedAt, null)
  assert.equal(data.completions.length, 0)
  assert.equal(dailyStats(data, '2026-01-02', new Date(instant(2026, 1, 2))).completed, 0)
})

test('a missed planned day stays missed when the task is completed later', () => {
  let data = createTask(emptyWorkspace(), taskInput('2026-01-02'), instant(2026, 1, 1))
  const id = data.tasks[0].id
  assert.equal(dailyStats(data, '2026-01-02', new Date(instant(2026, 1, 3))).missed, 1)
  data = completeTask(data, id, instant(2026, 1, 3))
  assert.equal(dailyStats(data, '2026-01-02', new Date(instant(2026, 1, 3, 13))).missed, 1)
  assert.equal(dailyStats(data, '2026-01-03', new Date(instant(2026, 1, 3, 13))).completed, 1)
})

test('rescheduling preserves earlier daily plans without marking an unscheduled day as missed', () => {
  let data = createTask(emptyWorkspace(), taskInput('2026-01-04'), instant(2026, 1, 1))
  const id = data.tasks[0].id
  data = editTask(data, id, taskInput('2026-01-05'), instant(2026, 1, 2))
  assert.equal(dailyStats(data, '2026-01-04', new Date(instant(2026, 1, 6))).planned, 0)
  assert.equal(dailyStats(data, '2026-01-05', new Date(instant(2026, 1, 6))).planned, 1)
  assert.equal(dailyStats(data, '2026-01-03', new Date(instant(2026, 1, 6))).percentage, null)
})

test('deleting a project keeps its tasks, and deleting a task clears its records', () => {
  const projectInput = { name: 'Test project', category: '', description: '', deadline: '2026-01-10', priority: 'Medium', color: '#123', tint: '#eee' }
  let data = createProject(emptyWorkspace(), projectInput, instant(2026, 1, 1))
  const projectId = data.projects[0].id
  data = createTask(data, { ...taskInput('2026-01-02'), projectId }, instant(2026, 1, 1))
  const taskId = data.tasks[0].id
  data = deleteProject(data, projectId)
  assert.equal(data.projects.length, 0)
  assert.equal(data.tasks[0].projectId, null)
  data = completeTask(data, taskId, instant(2026, 1, 2))
  data = deleteTask(data, taskId)
  assert.deepEqual([data.tasks.length, data.completions.length, data.plans.length], [0, 0, 0])
})

test('stored workspace survives JSON round-trip and unknown formats are rejected', () => {
  const data = createTask(emptyWorkspace(), taskInput('2026-01-02'), instant(2026, 1, 1))
  assert.deepEqual(parseWorkspace(JSON.stringify(data)), data)
  assert.throws(() => parseWorkspace('{"version":99,"tasks":[]}'))
})
