import { createRoot } from "react-dom/client";
import { EditorApp } from "../../packages/react/EditorApp";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<EditorApp />);
