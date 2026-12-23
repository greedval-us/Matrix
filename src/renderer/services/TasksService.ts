import { getStoreApi } from '../infrastructure/desktopApi.ts';

type TasksStore = Pick<
  ReturnType<typeof getStoreApi>,
  'getTasks' | 'addTask' | 'updateTask' | 'toggleTaskDone' | 'deleteTask'
>;

export class TasksService {
  private readonly storeAPI: TasksStore;

  constructor(storeAPI: TasksStore = getStoreApi()) {
    this.storeAPI = storeAPI;
  }
  loadTasks() {
    return this.storeAPI.getTasks();
  }
  addTask(title: string, text?: string) {
    return this.storeAPI.addTask(title, text);
  }
  updateTask(id: string, title: string, text: string) {
    return this.storeAPI.updateTask(id, title, text);
  }
  toggleTaskDone(id: string) {
    return this.storeAPI.toggleTaskDone(id);
  }
  deleteTask(id: string) {
    return this.storeAPI.deleteTask(id);
  }
}
