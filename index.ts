// Read the competition.json file
import { sleep } from "bun";
import fs from "fs/promises";
import path from "path";
import { generateDoubleEliminationBracket } from "./brackets/team/double-elimination";
import { generateRoundsBracket } from "./brackets/team/rounds";
import { addSpectator, createCompetition, createTeam } from "./nadeo";
import type { Competition, CompetitionInput } from "./types";

async function main() {
  const args = process.argv.slice(2);

  if (args[0] === "generate-teams" || args[0] === "sync-assets") {
    const script = args[0] === "generate-teams" ? "generate-teams.ts" : "sync-assets.ts";
    const proc = Bun.spawn(["bun", "run", script, ...args.slice(1)], {
      stdio: ["inherit", "inherit", "inherit"],
    });
    process.exit(await proc.exited);
  }

  let competitionId: number | null = null;
  const competitionPath = path.join(__dirname, "competition.json");
  const competitionData = await fs.readFile(competitionPath, "utf-8");
  const competitionInput: CompetitionInput = JSON.parse(competitionData);

  if (args.length > 0 && args[0]) {
    competitionId = parseInt(args[0], 10);
    if (isNaN(competitionId)) {
      console.error("Invalid competition ID provided as argument.");
      process.exit(1);
    }
    console.log(`Using existing competition with ID: ${competitionId}`);

    const option = args[1];

    if (!option || option === "teams") {
      const teams = competitionInput.teams || [];
      for (const team of teams) {
        try {
          await createTeam(competitionId, team);
        } catch (error) {
          console.error(error);
        }
      }
    }

    if (!option || option === "spectators") {
      const spectators = competitionInput.spectators || [];
      for (const spectator of spectators) {
        try {
          await addSpectator(competitionId, spectator);
        } catch (error) {
          console.error(error);
        }
      }
    }

    return;
  }

  console.log("No competition ID provided. Generating new competition...");

  try {
    switch (competitionInput.participantType) {
      case "TEAM":
        console.log("Generating team-based competition...");

        const competition: Competition = {
          clubId: competitionInput.clubId,
          name: competitionInput.name,
          description: competitionInput.description,
          rulesUrl: competitionInput.rulesUrl || null,
          startDate: "",
          maxPlayers: 10000,
          allowedZone: "",
          participantType: competitionInput.participantType,
          rounds: [],
          spotStructure: {
            version: 1,
            rounds: [],
          },
        };

        switch (competitionInput.bracketType) {
          case "DOUBLE_ELIMINATION":
            console.log("Generating double elimination bracket...");

            const {
              rounds: rounds_DOUBLE_ELIMINATION,
              spotStructure: spotStructure_DOUBLE_ELIMINATION,
            } = generateDoubleEliminationBracket(competitionInput);

            competition.rounds = rounds_DOUBLE_ELIMINATION;
            competition.spotStructure = spotStructure_DOUBLE_ELIMINATION;

            break;
          case "ROUNDS":
            console.log("Generating rounds-based competition...");

            const {
              rounds: rounds_ROUNDS,
              spotStructure: spotStructure_ROUNDS,
            } = generateRoundsBracket(competitionInput);

            competition.rounds = rounds_ROUNDS;
            competition.spotStructure = spotStructure_ROUNDS;

            break;
          default:
            throw `Unsupported bracket type: ${competitionInput.bracketType}`;
        }

        const competitionId = await createCompetition(competition);

        await sleep(1000); // Wait for 5 seconds to ensure the competition is fully created before adding teams

        const teams = competitionInput.teams || [];
        for (const team of teams) {
          try {
            await createTeam(competitionId, team);
          } catch (error) {
            console.error(error);
          }
        }

        const spectators = competitionInput.spectators || [];
        for (const spectator of spectators) {
          try {
            await addSpectator(competitionId, spectator);
          } catch (error) {
            console.error(error);
          }
        }

        // Write the generated competition to a file
        const outputPath = path.join(__dirname, "generated_competition.json");
        await fs.writeFile(
          outputPath,
          JSON.stringify(competition, null, 2),
          "utf-8",
        );
        console.log(`Generated competition saved to ${outputPath}`);

        break;
      default:
        throw `Unsupported participant type: ${competitionInput.participantType}`;
    }
  } catch (error) {
    console.error("Error generating competition:", error);
    return;
  }

  console.log("Competition generation completed successfully.");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
