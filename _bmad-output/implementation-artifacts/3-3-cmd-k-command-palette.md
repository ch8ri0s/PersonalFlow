# Story 3.3: Cmd+K Command Palette

Status: ready-for-dev

## Story

As a user,
I want to press Cmd+K from anywhere in the app to search,
So that I can find contacts instantly without navigating to a search page.

## Acceptance Criteria

1. **Given** I am anywhere in the application **When** I press Cmd+K (or Ctrl+K on Windows) **Then** a command palette modal appears with a search input focused

2. **Given** the command palette is open **When** I start typing **Then** search results appear immediately below the input **And** results show avatar, name, company, role, and last interaction date

3. **Given** I see search results in the command palette **When** I use arrow keys to navigate and press Enter **Then** I navigate to the selected contact's profile **And** the command palette closes

4. **Given** the command palette is open **When** I press Escape **Then** the command palette closes without navigation

5. **Given** the command palette is open **When** I type a command prefix like ">" **Then** I see available commands (e.g., ">new contact", ">settings")

## Tasks / Subtasks

- [ ] Task 1: Create CommandPalette component (AC: #1, #2)
  - [ ] 1.1 Create `CommandPalette.tsx` component with cmdk pattern
  - [ ] 1.2 Use Dialog/Modal from existing ui library
  - [ ] 1.3 Auto-focus search input on open
  - [ ] 1.4 Display avatar, name, company, role, last interaction

- [ ] Task 2: Implement global keyboard shortcut (AC: #1)
  - [ ] 2.1 Create `useCommandPalette` hook for global state
  - [ ] 2.2 Add Cmd+K / Ctrl+K listener at App level
  - [ ] 2.3 Handle platform detection for correct modifier key
  - [ ] 2.4 Prevent default browser behavior

- [ ] Task 3: Implement navigation and keyboard controls (AC: #3, #4)
  - [ ] 3.1 Add arrow key navigation for results list
  - [ ] 3.2 Highlight currently selected result
  - [ ] 3.3 Navigate to contact on Enter key
  - [ ] 3.4 Close palette on Escape key
  - [ ] 3.5 Integrate with react-router for navigation

- [ ] Task 4: Implement command mode (AC: #5)
  - [ ] 4.1 Detect ">" prefix for command mode
  - [ ] 4.2 Define available commands: new contact, settings, etc.
  - [ ] 4.3 Filter commands based on typed text
  - [ ] 4.4 Execute command on selection

- [ ] Task 5: Integrate search with existing hooks (AC: #2)
  - [ ] 5.1 Reuse useContactTextSearch from Story 3.1
  - [ ] 5.2 Add last interaction date to search results
  - [ ] 5.3 Show recent contacts when input is empty

- [ ] Task 6: Write tests
  - [ ] 6.1 Test keyboard shortcut registration
  - [ ] 6.2 Test search result display
  - [ ] 6.3 Test keyboard navigation
  - [ ] 6.4 Test command mode parsing

## Dev Notes

### Architecture Compliance

- **UI Library**: Use existing shadcn/ui Dialog component
- **Pattern**: Follow cmdk (command-k) pattern popular in modern apps
- **State**: Use Zustand or React context for global palette state

### Recommended Library

Consider using `cmdk` (https://cmdk.paco.me/) - a headless command palette library:

```bash
npm install cmdk
```

Or build custom using existing Dialog component from `src/renderer/src/ui/dialog.tsx`

### Key Implementation Patterns

```typescript
// useCommandPalette hook pattern
export function useCommandPalette() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return { isOpen, setIsOpen };
}
```

### Existing Components to Leverage

- `src/renderer/src/ui/dialog.tsx` - Base dialog component
- `src/renderer/src/ui/Avatar.tsx` - Avatar component
- `src/renderer/src/hooks/domain/useContactTextSearch.ts` - From Story 3.1
- `react-router-dom` - Navigation

### Project Structure Notes

- Component: `src/renderer/src/components/CommandPalette/CommandPalette.tsx`
- Hook: `src/renderer/src/hooks/ui/useCommandPalette.ts`
- Add to App.tsx or layout component

### Testing Standards

- Test keyboard event handling
- Test accessibility (ARIA attributes)
- Test navigation integration
- Use React Testing Library for component tests

### References

- [Source: src/renderer/src/ui/dialog.tsx - existing dialog component]
- [Source: Epic 3 acceptance criteria - Cmd+K behavior]
- [Inspiration: VS Code, Linear, Notion command palettes]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
