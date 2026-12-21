import { Calculator, Dices, GraduationCap, Grid3x3, Hash, Target } from "lucide-react";

export const SECTIONS = [
  { href: "/basic-strategy", label: "Basic strategy drills", short: "Basic", icon: GraduationCap },
  { href: "/deviation-drills", label: "Deviation drills", short: "Drills", icon: Target, group: "Deviations" },
  { href: "/charts", label: "Deviation charts", short: "Charts", icon: Grid3x3, group: "Deviations" },
  { href: "/count", label: "Count and decks trainer", short: "Count", icon: Hash },
  { href: "/casino", label: "All-in-one table", short: "Table", icon: Dices },
  { href: "/ev", label: "EV and risk of ruin", short: "EV", icon: Calculator },
];
