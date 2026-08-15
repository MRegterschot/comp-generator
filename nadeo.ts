import type { Competition, Spectator, Team } from "./types";

const MEET_URL = "https://meet.trackmania.nadeo.club/api";
const PROD_URL = "https://prod.trackmania.core.nadeo.online";

const SERVICE_NAME = process.env.SERVICE_NAME;
const SERVICE_PASS = process.env.SERVICE_PASS;

const token = await getToken();

export async function createCompetition(
  competition: Competition,
): Promise<number> {
  const response = await fetch(`${MEET_URL}/competitions/web/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `nadeo_v1 t=${token}`,
    },
    body: JSON.stringify(competition),
  });

  if (!response.ok) {
    const errorText = await response.text();
    const matchCount =
      competition.spotStructure.rounds[0]?.matchGeneratorData?.matches
        ?.length ?? 0;
    if (matchCount > 16) {
      throw `Failed to create competition: ${response.status} ${response.statusText} - ${errorText}. Note: If a competition is too big it might throw an error, even though it is created successfully. Please check the Nadeo website to see if the competition was created.`;
    } else {
      throw `Failed to create competition: ${response.status} ${response.statusText} - ${errorText}`;
    }
  }

  const data = (await response.json()) as { id: number };

  console.log(`Competition created with ID: ${data.id}`);
  return data.id;
}

export async function createTeam(
  competitionId: number,
  team: Team,
): Promise<void> {
  if (team.qualified) return;

  const competitionTeam = {
    id: team.teamName,
    name: team.teamName,
    seed: team.seed,
    members: team.players
      .filter((player) => player.role !== "Substitute")
      .map((player) => ({
        member: player.accountId,
      })),
  };

  const response = await fetch(
    `${MEET_URL}/competitions/${competitionId}/teams`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `nadeo_v1 t=${token}`,
      },
      body: JSON.stringify(competitionTeam),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw `Failed to create team: ${response.status} ${response.statusText} - ${errorText}`;
  }

  console.log(`Team "${team.teamName}" created successfully.`);
}

export async function addSpectator(
  competitionId: number,
  spectator: Spectator,
): Promise<void> {
  const ROLE_MAP: Record<string, number> = {
    SPECTATOR: 0,
    REFEREE: 10,
    ADMIN: 20,
  };

  const competitionSpectator = {
    spectator: spectator.accountId,
    level: spectator.role ? ROLE_MAP[spectator.role] || 0 : 0,
  };

  const response = await fetch(
    `${MEET_URL}/competitions/${competitionId}/spectators`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `nadeo_v1 t=${token}`,
      },
      body: JSON.stringify(competitionSpectator),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw `Failed to add spectator: ${response.status} ${response.statusText} - ${errorText}`;
  }

  console.log(`Spectator "${spectator.accountId}" added successfully.`);
}

async function getToken(
  audience: string = "NadeoLiveServices",
): Promise<string> {
  if (!SERVICE_NAME || !SERVICE_PASS) throw "Missing service credentials";

  const response = await fetch(`${PROD_URL}/v2/authentication/token/basic`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${SERVICE_NAME}:${SERVICE_PASS}`).toString("base64")}`,
    },
    body: JSON.stringify({
      audience,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw `Failed to get token: ${response.status} ${response.statusText} - ${errorText}`;
  }

  const data = (await response.json()) as { accessToken: string };
  return data.accessToken;
}
