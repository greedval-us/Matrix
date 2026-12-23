import { existsSync } from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";
import { FileService } from "../services/FileService.ts";
import { FileDialogHandler } from "./FileDialogHandler.ts";
import { StoreService } from "../services/StoreService.ts";
import { StoreHandler } from "./StoreHandler.ts";
import { SearchHandler } from "./SearchHandler.ts";
import { RecordsService } from "../services/RecordsService.ts";
import { RecordsHandler } from "./RecordsHandler.ts";
import { ServerConnectionService } from "../services/ServerConnectionService.ts";
import { createDeviceIdentityStore } from "../services/DeviceAccessCredentials.ts";
import { GrpcRecordsRepository } from "../services/records/GrpcRecordsRepository.ts";
import { BUNDLED_CA_FILENAME } from "../../shared/constants/serverConfig.ts";
import { AppUpdateService } from '../services/updates/AppUpdateService.ts';
import { GrpcReleaseRepository } from '../services/updates/GrpcReleaseRepository.ts';
import { PortableInstaller } from '../services/updates/PortableInstaller.ts';
import { releaseTarget } from '../services/updates/releasePolicy.ts';
import { UpdateHandler } from './UpdateHandler.ts';

export class IPCManager {
  private handlers: Array<{ register(): void; shutdown(): void | Promise<void> }> = [];

  init() {
    if (this.handlers.length) return;
    const storeService = new StoreService({
      theme: { type: "string", default: "light" },
      lastOpenedFile: { type: "string", default: "" },
    });
    const certificatePath = app.isPackaged ? path.join(process.resourcesPath, BUNDLED_CA_FILENAME) : "";
    const connectionService = new ServerConnectionService(storeService, {
      bundledCertificatePath: existsSync(certificatePath) ? certificatePath : "",
      safeStorage,
      deviceIdentityStore: createDeviceIdentityStore(app.getPath("userData")),
    });
    this.handlers = [
      new FileDialogHandler(new FileService()),
      new StoreHandler(storeService),
      new SearchHandler(storeService, { connectionService }),
      new RecordsHandler(new RecordsService({ repository: new GrpcRecordsRepository({ connectionService }) })),
      new UpdateHandler(new AppUpdateService({
        repository: new GrpcReleaseRepository({ connectionService }),
        currentVersion: app.getVersion(), target: releaseTarget(),
        directory: path.join(app.getPath('userData'), 'updates', 'downloads'),
        installer: new PortableInstaller({ app }),
        currentExecutable: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      })),
    ];
    this.handlers.forEach((handler) => handler.register());
  }

  async shutdown() {
    const handlers = this.handlers;
    this.handlers = [];
    await Promise.all(handlers.map((handler) => handler.shutdown()));
  }
}
