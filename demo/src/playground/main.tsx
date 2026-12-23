import { createRoot } from "react-dom/client";
import "@bloodmark/react/ui/ui.css";
import "./playground.css";
import "./agent";
import { Playground } from "./Playground";
import { start } from "./store";

void start();
createRoot(document.getElementById("root")!).render(<Playground />);
