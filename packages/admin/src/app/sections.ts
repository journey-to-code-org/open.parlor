// The admin app's parts: a tab each, and a page at /admin/<value>.
export const SECTIONS = [
  { value: "overview", label: "Overview" },
  { value: "tables", label: "Tables" },
  { value: "players", label: "Players" },
  { value: "houses", label: "Houses" },
  { value: "games", label: "Games" },
  { value: "tuning", label: "Tuning" },
  { value: "inspector", label: "Inspector" },
  { value: "designs", label: "Card designs" },
  { value: "courses", label: "Courses & lanes" },
  { value: "shootout", label: "Road to the Shootout" },
  { value: "keep", label: "Cinderkeep levels" },
  { value: "activity", label: "Activity" },
] as const;
