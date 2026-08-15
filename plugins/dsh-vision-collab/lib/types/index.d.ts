export declare const name: string;
export declare const inject: string[];
export interface ProviderProfile { baseUrl: string; model: string; apiKeyEnv?: string; credentialsPath?: string; timeoutMs?: number; maxTokens?: number; }
export interface CollabConfig {
  baseUrl?: string;
  model?: string;
  apiKeyEnv?: string;
  credentialsPath?: string;
  timeoutMs?: number;
  maxTokens?: number;
  language?: string;
  output?: 'prose' | 'evidence';
  providers?: ProviderProfile[];
}
export declare const Config: any;
export declare function apply(ctx: any, config?: CollabConfig): void;
