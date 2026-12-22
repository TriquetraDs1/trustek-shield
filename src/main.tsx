import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { ThemeProvider } from "./components/ThemeProvider";

// Earlier versions kept a placeholder login, with unhashed passwords, in this browser. Remove it.
try {
  localStorage.removeItem("trustek_users");
  localStorage.removeItem("trustek_user");
} catch {
  // Storage is blocked, so there is nothing saved to remove.
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider defaultTheme="dark" storageKey="trustek-theme">
    <App />
  </ThemeProvider>
);
