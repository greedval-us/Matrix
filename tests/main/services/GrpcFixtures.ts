import type { GrpcConfig, GrpcConnection } from '../../../src/main/utils/grpcConnection';
export type FixtureConfig = Omit<GrpcConfig, 'pageSize' | 'caCertificate'> & Partial<Pick<GrpcConfig, 'pageSize' | 'caCertificate'>>;

export function fixtureConnection(source: { getResolvedConfig(): Promise<FixtureConfig> }): GrpcConnection {
  return {
    async getResolvedConfig() {
      return { pageSize: 1000, caCertificate: Buffer.from('test CA'), ...await source.getResolvedConfig() };
    },
  };
}
