import { ServiceResult } from '../../../types/services';
import {
  NetworkGraphOptions,
  NetworkGraph,
  RelationshipStrengthData,
  InfluentialContactsOptions,
  InfluentialContact,
  BridgeContactsOptions,
  BridgeContact
} from '../types';

export interface INetworkGraphBuilder {
  getNetworkGraph(options?: NetworkGraphOptions): Promise<ServiceResult<NetworkGraph>>;
  calculateRelationshipStrength(
    contactId1: string,
    contactId2: string
  ): Promise<ServiceResult<RelationshipStrengthData>>;
  getInfluentialContacts(
    options?: InfluentialContactsOptions
  ): Promise<ServiceResult<InfluentialContact[]>>;
  getBridgeContacts(options?: BridgeContactsOptions): Promise<ServiceResult<BridgeContact[]>>;
  calculateNetworkMetrics(contactId: string): Promise<ServiceResult<{
    degree: number;
    betweenness: number;
    closeness: number;
    pagerank: number;
  }>>;
  findCommunities(): Promise<ServiceResult<Array<{
    id: string;
    members: string[];
    density: number;
  }>>>;
}