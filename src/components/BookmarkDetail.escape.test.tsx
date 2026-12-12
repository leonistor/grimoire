import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useEffect, useState } from "react";
import type React from "react";
import { BookmarkDetail } from "./BookmarkDetail";
import type { UIBookmark } from "@/hooks/use-bookmarks";
import * as api from "@/lib/api";

vi.mock("./PipelineRecoveryPanel", () => ({ PipelineRecoveryPanel: () => null }));
vi.mock("./PipelineBadge", () => ({ PipelineBadge: () => null }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("react-markdown", () => ({ default: ({ children }: { children: string }) => <div>{children}</div> }));

async function openCategoryCombobox(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /change category/i }));
  await user.click(screen.getByRole("combobox", { name: "Category name" }));
  return screen.findByPlaceholderText("Search categories…");
}

const bookmark: UIBookmark = {
  id: "bm-1",
  url: "https://example.com/article",
  title: "Test Article",
  rawTitle: "Test Article",
  summary: "A short summary",
  domain: "example.com",
  favicon: "https://example.com/favicon.ico",
  tags: [],
  category: "Tech",
  category_id: "cat-1",
  status: "indexed",
  savedAt: "2024-01-15T10:00:00Z",
  updatedAt: "2024-01-15T10:00:00Z",
  is_pinned: 0,
  is_archived: 0,
  read_later: 0,
  read_at: null,
  opened_count: 0,
  last_opened_at: null,
  notes: null,
};

function Harness({ onUpdateCategory, onOpenChange }: {
  onUpdateCategory: (id: string, category: string) => void;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const [open, setOpen] = useState(true);
  return (
    <BookmarkDetail
      bookmark={bookmark}
      open={open}
      onOpenChange={(next) => { onOpenChange(next); setOpen(next); }}
      onUpdateTags={vi.fn()}
      onUpdateCategory={onUpdateCategory}
      onUpdateField={vi.fn()}
      onUpdateNotes={vi.fn()}
      relatedBookmarks={[]}
      onSelectRelated={vi.fn()}
    />
  );
}

describe("BookmarkDetail — Escape in the category editor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "getBookmark").mockReturnValue(new Promise(() => undefined) as never);
    // Cast the spies: the generated DTO types are deep enough to trip TS2589.
    const listCategories = vi.spyOn(api, "listCategories") as unknown as {
      mockResolvedValue: (value: unknown) => void;
    };
    listCategories.mockResolvedValue({
      data: [
        { id: "cat-1", name: "Tech", children: [] },
        { id: "cat-reading", name: "Reading", children: [] },
      ],
    });
    const createCategory = vi.spyOn(api, "createCategory") as unknown as {
      mockResolvedValue: (value: unknown) => void;
    };
    createCategory.mockResolvedValue({ data: { id: "cat-new", name: "Science" } });
  });

  it("cancels the edit without saving and keeps the sheet open", async () => {
    const user = userEvent.setup();
    const onUpdateCategory = vi.fn();
    const onOpenChange = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Harness onUpdateCategory={onUpdateCategory} onOpenChange={onOpenChange} />
      </QueryClientProvider>
    );

    const search = await openCategoryCombobox(user);
    await user.type(search, "Science");
    // The custom entry only offers creation; Escape must not adopt it.
    expect(screen.getByText(/Create new category “Science”/)).toBeInTheDocument();
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByPlaceholderText("Search categories…")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onUpdateCategory).not.toHaveBeenCalled();
    expect(api.createCategory).not.toHaveBeenCalled();

    // A second Escape, with no editor open, closes the sheet as usual.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("still changes the category from the keyboard", async () => {
    const user = userEvent.setup();
    const onUpdateCategory = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Harness onUpdateCategory={onUpdateCategory} onOpenChange={vi.fn()} />
      </QueryClientProvider>
    );

    const search = await openCategoryCombobox(user);
    await user.type(search, "Reading{Enter}");

    await waitFor(() => expect(onUpdateCategory).toHaveBeenCalledWith("bm-1", "cat-reading"));
  });
});
