export interface Channel {
  id: string;
  name: string;
  stream_url: string;
  url?: string;
  cookie?: string;
  cookie_expires?: string;
  cookie_url?: string;
  key_id?: string;
  keyId?: string;
  key?: string;
  key_val?: string;
  licenseKey?: string;
  licenseUrl?: string;
  license_url?: string;
  tvgId?: string;
  logo?: string;
  category: string;
  group?: string;
  referer?: string;
  userAgent?: string;
  origin?: string;
  headers?: Record<string, string>;
  fromStarM3u?: boolean;
  status?: string;
  event_category?: string;
  language?: string;
  region?: string;
  match_id?: string;
  matchId?: string;
  startTime?: string;
  source?: string;
  proxy_url?: string;
  raw_id?: string;
  is_stb?: boolean;
  contentId?: string;
  sportlink?: string[];
  [key: string]: any;
}

export type StatusType = 'ok' | 'warn' | 'err';

export interface StatusToastState {
  show: boolean;
  message: string;
  type: StatusType;
}
