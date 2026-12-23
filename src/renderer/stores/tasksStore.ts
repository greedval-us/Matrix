import type { Task } from '../../shared/ipc/desktop';
import { defineStore } from 'pinia';
import { TasksService } from '../services/TasksService.ts';
import { usePendingOperations } from './usePendingOperations.ts';

export const useTasksStore = defineStore('tasks', () => {
  const service = new TasksService();
  const { state, publicState, run } = usePendingOperations<{ tasks: Task[] }>({ tasks: [] });

  const loadTasks = () => run(async () => { state.tasks = await service.loadTasks(); });
  const addTask = (title: string, text?: string) => run(async () => {
    const task = await service.addTask(title, text);
    state.tasks.push(task);
    return task;
  });
  const updateTask = (id: string, title: string, text: string) => run(async () => {
    await service.updateTask(id, title, text);
    const task = state.tasks.find(item => item.id === id);
    if (task) {
      task.title = title ?? task.title;
      task.text = text ?? task.text;
    }
  });
  const toggleTaskDone = (id: string) => run(async () => {
    await service.toggleTaskDone(id);
    state.tasks = await service.loadTasks();
  });
  const deleteTask = (id: string) => run(async () => {
    await service.deleteTask(id);
    state.tasks = state.tasks.filter(item => item.id !== id);
  });
  const clearTasks = () => { state.tasks = []; };

  return { state: publicState, loadTasks, addTask, updateTask, toggleTaskDone, deleteTask, clearTasks };
});
