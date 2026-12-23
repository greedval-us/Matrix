import path from 'path';
import { fileURLToPath } from 'url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const loaderOpts = {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
};

type Packages = {
  'records.proto': import('../../../.cache/proto/records').ProtoGrpcType;
  'base_search.proto': import('../../../.cache/proto/base_search').ProtoGrpcType;
  'database_all.proto': import('../../../.cache/proto/database_all').ProtoGrpcType;
  'releases.proto': import('../../../.cache/proto/releases').ProtoGrpcType;
};

export function loadProto<K extends keyof Packages>(protoPath: K): Packages[K];
export function loadProto(protoPath: string): unknown {
  const fullPath = path.join(__dirname, '../../protos', protoPath);
  const packageDefinition = protoLoader.loadSync(fullPath, loaderOpts);
  return grpc.loadPackageDefinition(packageDefinition);
}

export { grpc };
