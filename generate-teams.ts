import clipboardy from "clipboardy";
import csv from "csv-parser";
import fs from "fs";

const args = process.argv.slice(2);

if (args.length === 0) {
  console.log("Usage: bun run generate-teams.ts <file>");
  process.exit(1);
}

let filename = args[0];

const INPUT_DIR = "./registrations/input";
const OUTPUT_DIR = "./registrations/output";

if (!fs.existsSync(`${INPUT_DIR}/${filename}-registration-requests.csv`)) {
  console.log("File not found");
  process.exit(1);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// Optional: teams already qualified (e.g. byes from a previous split) are seeded 0 and skipped
const qualifiedTeamsPath = `${INPUT_DIR}/${filename}-qualified.json`;
const qualifiedTeams: string[] = fs.existsSync(qualifiedTeamsPath)
  ? JSON.parse(fs.readFileSync(qualifiedTeamsPath, "utf-8"))
  : [];

const DASHMAP_URL = "https://api.dashmap.live";
const DASHMAP_AUTH = process.env.DASHMAP_AUTH_TOKEN;

type Team = {
  Id: string;
  Name: string;
  LogoUrl?: string;
  Players: Player[];
};

type Player = {
  AccountId: string;
  Name?: string;
  PhotoUrl?: string;
};

type PlayerWithTeam = Player & { Team: string };

const results: Team[] = [];
const teams: Team[] = [];
const players: PlayerWithTeam[] = [];

type ODTeam = {
  teamName: string;
  region: string;
  seed?: number;
  qualified?: boolean;
  players: ODPlayer[];
};

type ODPlayer = {
  accountId: string;
  name: string;
  country: string;
  role: string;
};

type ODPlayerWithTeam = ODPlayer & { team: string };

const odResults: ODTeam[] = [];
const odTeams: ODTeam[] = [];
const odPlayers: ODPlayerWithTeam[] = [];

async function uploadImagesToDashmap() {
  if (!DASHMAP_AUTH) {
    console.warn("DASHMAP_AUTH_TOKEN not set, skipping image upload.");
    return;
  }

  const fileNamesLogos = fs.existsSync(
    `${INPUT_DIR}/${filename}-registration-request-images`,
  )
    ? fs.readdirSync(`${INPUT_DIR}/${filename}-registration-request-images`)
    : [];

  const fileNamesPhotos = fs.existsSync(`${INPUT_DIR}/${filename}-photos`)
    ? fs.readdirSync(`${INPUT_DIR}/${filename}-photos`)
    : [];

  const fileNames = [...fileNamesLogos, ...fileNamesPhotos];

  const files = fileNames.map((file) => {
    const filePath = fs.existsSync(
      `${INPUT_DIR}/${filename}-registration-request-images/${file}`,
    )
      ? `${INPUT_DIR}/${filename}-registration-request-images/${file}`
      : `${INPUT_DIR}/${filename}-photos/${file}`;
    return {
      name: file,
      file: fs.readFileSync(filePath),
    };
  });

  const overrideFileNames = fs.existsSync(
    `${INPUT_DIR}/${filename}-registration-request-images-override`,
  )
    ? fs.readdirSync(`${INPUT_DIR}/${filename}-registration-request-images-override`)
    : [];

  overrideFileNames.forEach((file) => {
    const filePath = `${INPUT_DIR}/${filename}-registration-request-images-override/${file}`;

    // Override the file if it already exists in the files array, otherwise add it
    const existingFileIndex = files.findIndex((f) => f.name === file);

    if (existingFileIndex !== -1) {
      files[existingFileIndex] = {
        name: file,
        file: fs.readFileSync(filePath),
      };
    } else {
      files.push({
        name: file,
        file: fs.readFileSync(filePath),
      });
    }
  });

  // Split to chunks of 10
  const chunkSize = 10;
  for (let i = 0; i < files.length; i += chunkSize) {
    const chunk = files.slice(i, i + chunkSize);

    const formData = new FormData();

    chunk.forEach((file) => {
      const blob = new Blob([file.file], { type: "application/octet-stream" });
      formData.append(file.name, blob, file.name);
    });

    const response = await fetch(DASHMAP_URL, {
      method: "PUT",
      headers: {
        Authorization: DASHMAP_AUTH,
      },
      body: formData,
    });

    if (!response.ok) {
      console.error("Failed to upload images:", await response.text());
    } else {
      console.log(await response.text());
    }
  }

  console.log("Image upload complete.");
}

await uploadImagesToDashmap();

function getDashmapUrl(logo: string): string {
  return `https://download.dashmap.live/overdrive/${logo}`;
}

fs.createReadStream(`${INPUT_DIR}/${filename}-registration-requests.csv`)
  .pipe(csv())
  .on("data", (row) => {
    const type = row["Request Type"];
    const teamName = row["Target Team"];
    const logo = row["Team Logo"];
    const accountId = row["Player Account ID"];
    const name = row["Player"];
    const country = row["Player Country"];
    const role = row["Starter or Substitute"];
    const region = row["Region you want to play in"];

    if (players.find((p) => p.AccountId === accountId)) {
      // Replace the existing player with the new one, to update the name if it has changed
      const existingPlayerIndex = odPlayers.findIndex(
        (p) => p.accountId === accountId,
      );
      if (existingPlayerIndex !== -1) {
        odPlayers[existingPlayerIndex] = {
          team: teamName,
          accountId: accountId,
          name: name,
          country: country,
          role: role,
        };
      }
      return;
    }

    if (type === "team_create") {
      // Id can be a random string, need to be unique for each team
      let id = Math.random().toString(36).substring(2, 15);
      while (teams.find((t) => t.Id === id)) {
        id = Math.random().toString(36).substring(2, 15);
      }

      teams.push({
        Id: id,
        Name: teamName,
        LogoUrl: logo ? getDashmapUrl(logo) : undefined,
        Players: [],
      });

      players.push({
        Team: teamName,
        AccountId: accountId,
        Name: name,
      });

      odTeams.push({
        teamName: teamName,
        region: region,
        players: [],
      });

      odPlayers.push({
        team: teamName,
        accountId: accountId,
        name: name,
        country: country,
        role: "Captain",
      });
    } else if (type === "team_join") {
      players.push({
        Team: teamName,
        AccountId: accountId,
        Name: name,
      });

      odPlayers.push({
        team: teamName,
        accountId: accountId,
        name: name,
        country: country,
        role: role,
      });
    }
  })
  .on("end", () => {
    for (const team of teams) {
      team.Players = players
        .filter((p) => p.Team === team.Name)
        .map((p) => ({
          AccountId: p.AccountId,
          Name: p.Name,
        })) as Player[];
      results.push(team);
    }

    results.sort((a, b) => a.Name.localeCompare(b.Name));

    // Create json file with the same name as the csv file, capi
    fs.writeFileSync(
      `${OUTPUT_DIR}/${filename}.json`,
      JSON.stringify(results, null, 2),
    );

    console.log("CSV file successfully processed and JSON file created.");

    for (const team of odTeams) {
      team.players = odPlayers
        .filter((p) => p.team === team.teamName)
        .map((p) => ({
          accountId: p.accountId,
          name: p.name,
          country: p.country,
          role: p.role,
        })) as ODPlayer[];
      odResults.push(team);
    }

    odResults.sort((a, b) => a.teamName.localeCompare(b.teamName));

    // Split regions into separate files
    const regions = Array.from(new Set(odResults.map((t) => t.region)));

    regions.forEach((region) => {
      const teamsInRegion = odResults.filter((t) => t.region === region);

      const qualifiedTeamsInRegion = teamsInRegion.filter((t) =>
        qualifiedTeams.includes(t.teamName),
      );

      // Give teams a random seed from 1 to teamsInRegion.length, without duplicates
      const seeds = Array.from(
        { length: teamsInRegion.length - qualifiedTeamsInRegion.length },
        (_, i) => i + 1,
      );

      teamsInRegion.forEach((team) => {
        if (qualifiedTeamsInRegion.some((t) => t.teamName === team.teamName)) {
          team.qualified = true;
          team.seed = 0;
          return;
        }

        const randomIndex = Math.floor(Math.random() * seeds.length);
        team.seed = seeds[randomIndex];
        team.qualified = false;
        seeds.splice(randomIndex, 1);
      });

      fs.writeFileSync(
        `${OUTPUT_DIR}/${filename}-${region.toLowerCase()}.json`,
        JSON.stringify(teamsInRegion, null, 2),
      );

      console.log(
        `${teamsInRegion.length} teams in region ${region} processed and JSON file created.`,
      );
    });

    // Check if a team only has 1 player
    const teamsWithOnePlayer = odResults.filter((t) => t.players.length === 1);
    if (teamsWithOnePlayer.length > 0) {
      console.warn(
        "The following teams only have 1 player\n",
        teamsWithOnePlayer
          .map(
            (t) => `${t.teamName} (${t.players.map((p) => p.name).join(", ")})`,
          )
          .join("\n"),
      );
    }

    // Check if team has more than 1 starter
    const teamsWithMultipleStarters = odResults.filter(
      (t) => t.players.filter((p) => p.role === "Starter").length > 1,
    );
    if (teamsWithMultipleStarters.length > 0) {
      console.warn(
        "The following teams have more than 1 starter\n",
        teamsWithMultipleStarters
          .map(
            (t) => `${t.teamName}\n  ${t.players
              .map((p) => `${p.name} (${p.role})`)
              .join("\n  ")}`,
          )
          .join("\n"),
      );
    }

    // Check if team has more than 2 substitutes
    const teamsWithMultipleSubstitutes = odResults.filter(
      (t) => t.players.filter((p) => p.role === "Substitute").length > 2,
    );
    if (teamsWithMultipleSubstitutes.length > 0) {
      console.warn(
        "The following teams have more than 2 substitutes\n",
        teamsWithMultipleSubstitutes
          .map(
            (t) => `${t.teamName}\n  ${t.players
              .map((p) => `${p.name} (${p.role})`)
              .join("\n  ")}`,
          )
          .join("\n"),
      );
    }

    const grouped: Record<string, ODTeam[]> = {
      EMEA: [] as ODTeam[],
      NCSA: [] as ODTeam[],
      APAC: [] as ODTeam[],
    };

    for (const team of odResults) {
      // If team is qualified, skip
      if (qualifiedTeams.includes(team.teamName)) {
        continue;
      }

      grouped[team.region]?.push(team);
    }

    // --- 2. Flatten team into 5 columns ---
    const flattenTeam = (team?: ODTeam): string[] => {
      if (!team) return ["", "", "", "", ""];

      const players = team.players || [];

      // Player 1 is always the captain, then fill in the rest based on role and order of registration
      const player1 = players.find((p) => p.role === "Captain");
      // Player 2 is the first starter that is not the captain
      const player2 = players.find(
        (p) => p.role === "Starter" && p.accountId !== player1?.accountId,
      );
      // Substitute 1 is the first substitute
      const substitute1 = players.find((p) => p.role === "Substitute");
      // Substitute 2 is the second substitute
      const substitute2 = players.filter((p) => p.role === "Substitute")[1];

      return [
        team.teamName,
        player1?.name || "",
        player1?.accountId || "",
        player2?.name || "",
        player2?.accountId || "",
        substitute1?.name || "",
        substitute1?.accountId || "",
        substitute2?.name || "",
        substitute2?.accountId || "",
        "",
      ];
    };

    // --- 3. Headers ---
    const subHeaders = [
      "Teamname",
      "Player 1",
      "Player 1 Account ID",
      "Player 2",
      "Player 2 Account ID",
      "Substitute 1",
      "Substitute 1 Account ID",
      "Substitute 2",
      "Substitute 2 Account ID",
      "",
    ];

    const headerRow1 = [
      "EMEA",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "NCSA",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "APAC",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ].join("\t");

    const headerRow2 = [...subHeaders, ...subHeaders, ...subHeaders].join("\t");

    // --- 4. Build rows ---
    const maxRows = Math.max(
      grouped.EMEA!.length,
      grouped.NCSA!.length,
      grouped.APAC!.length,
    );

    const rows: string[][] = [];

    for (let i = 0; i < maxRows; i++) {
      rows.push([
        ...flattenTeam(grouped.EMEA![i]),
        ...flattenTeam(grouped.NCSA![i]),
        ...flattenTeam(grouped.APAC![i]),
      ]);
    }

    // --- 5. Output TSV ---
    const tsv = [headerRow1, headerRow2, ...rows.map((r) => r.join("\t"))].join(
      "\n",
    );

    try {
      clipboardy.writeSync(tsv);
      console.log("TSV copied to clipboard.");
    } catch (error) {
      console.warn(
        "Could not copy TSV to clipboard (no clipboard access in this environment). TSV output:",
      );
      console.log(tsv);
    }
  });

if (fs.existsSync(`${INPUT_DIR}/${filename}-photos.csv`)) {
  fs.createReadStream(`${INPUT_DIR}/${filename}-photos.csv`)
    .pipe(csv())
    .on("data", (row) => {
      const accountId = row["Player Account ID"];
      const photo = row["Photo"];

      const player = players.find((p) => p.AccountId === accountId);
      if (player) {
        player.PhotoUrl = getDashmapUrl(photo);
      }

      // Update the player in the results array as well
      for (const team of results) {
        const playerInTeam = team.Players.find(
          (p) => p.AccountId === accountId,
        );
        if (playerInTeam) {
          playerInTeam.PhotoUrl = getDashmapUrl(photo);
        }
      }
    })
    .on("end", () => {
      // Update the json file with the new photo urls
      fs.writeFileSync(
        `${OUTPUT_DIR}/${filename}.json`,
        JSON.stringify(results, null, 2),
      );
    });
}
