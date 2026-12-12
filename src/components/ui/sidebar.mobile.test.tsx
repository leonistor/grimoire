import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { Sidebar, SidebarProvider, SidebarTrigger, useSidebar } from "./sidebar";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));

function SidebarState() {
  const { openMobile } = useSidebar();
  return <span>{openMobile ? "sidebar-open" : "sidebar-closed"}</span>;
}

describe("mobile sidebar sheet", () => {
  it("opens as a Sheet and closes on Escape", async () => {
    render(
      <SidebarProvider>
        <SidebarTrigger />
        <Sidebar>
          <div>Navigation content</div>
        </Sidebar>
        <SidebarState />
      </SidebarProvider>
    );

    expect(screen.getByText("sidebar-closed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /toggle sidebar/i }));
    expect(await screen.findByText("sidebar-open")).toBeInTheDocument();
    expect(await screen.findByText("Navigation content")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.getByText("sidebar-closed")).toBeInTheDocument());
  });
});
