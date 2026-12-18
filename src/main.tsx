import { createRoot } from "react-dom/client";
import { App, autoStart } from "./app/App.tsx";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);
autoStart();
