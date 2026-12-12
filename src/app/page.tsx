"use client";

import { Shell } from "@/components/Shell";
import { useCore } from "@/lib/store";
import { ChatView } from "@/views/Chat";
import { ModelsView } from "@/views/Models";
import { MemoryView } from "@/views/Memory";
import { KnowledgeView } from "@/views/Knowledge";
import { LearningView } from "@/views/Learning";
import { AgentsView } from "@/views/Agents";
import { SystemView } from "@/views/System";
import { SettingsView } from "@/views/Settings";

export default function Page() {
  const view = useCore((s) => s.view);

  return (
    <Shell>
      {view === "chat" && <ChatView />}
      {view === "models" && <ModelsView />}
      {view === "memory" && <MemoryView />}
      {view === "knowledge" && <KnowledgeView />}
      {view === "learning" && <LearningView />}
      {view === "agents" && <AgentsView />}
      {view === "system" && <SystemView />}
      {view === "settings" && <SettingsView />}
    </Shell>
  );
}
