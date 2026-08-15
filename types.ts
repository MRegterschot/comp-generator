export type CompetitionInput = {
  clubId: number;
  name: string;
  description: string;
  rulesUrl?: string;
  participantType: "TEAM";
  bracketType: "DOUBLE_ELIMINATION" | "ROUNDS";
  startDate: string;
  matchLength: number;
  matchGap?: number;
  numTeams?: number;
  config: Pick<
    RoundConfig,
    "script" | "maps" | "pluginSettings" | "scriptSettings"
  >;
  teams?: Team[];
  rounds?: RoundInput[];
  spectators?: Spectator[];
};

export type RoundInput = {
  name?: string;
  startDate: string;
  matchCount: number;
};

export type Spectator = {
  accountId: string;
  role?: "SPECTATOR" | "REFEREE" | "ADMIN";
};

export type Team = {
  teamName: string;
  region?: string;
  seed: number;
  qualified?: boolean;
  players: {
    accountId: string;
    name?: string;
    country?: string;
    role?: "Captain" | "Starter" | "Substitute";
  }[];
};

export type Competition = {
  clubId: number;
  name: string;
  description: string;
  rulesUrl: string | null;
  startDate: string;
  maxPlayers: number;
  allowedZone: string;
  participantType: "TEAM";
  rounds: Round[];
  spotStructure: SpotStructure;
};

export type Round = {
  name: string;
  position: number;
  startDate: string;
  endDate: string;
  nbMatches: number;
  qualifier: null;
  leaderboardType: "BRACKET";
  config: RoundConfig;
  teamLeaderboardType: "TEAM_SCORE";
};

export type RoundConfig = {
  name: string;
  maps: string[];
  script: string;
  plugin: string;
  pluginSettings: PluginSettings;
  password: string;
  maxPlayers: number;
  maxSpectators: number;
  scriptSettings: ScriptSettings;
};

export type PluginSettings = Record<string, string | number | boolean>;
export type ScriptSettings = Record<string, string | number | boolean>;

export type SpotStructure = {
  version: number;
  rounds: SpotStructureRound[];
};

export type SpotStructureRound = {
  name: string;
  matchGeneratorType: "spot_filler";
  matchGeneratorData: SpotFillerData;
};

export type SpotFillerData = {
  matches: SpotMatch[];
};

export type SpotMatch = {
  spots: Spot[];
  settings: Array<unknown>;
};

export type Spot = BracketSpot | SeedingSpot;

export type BracketSpot = {
  spotType: "team_match_participant";
  roundPosition: number;
  matchPosition: number;
  rank: number;
};

export type SeedingSpot = {
  spotType: "competition_team";
  seed: number;
};
