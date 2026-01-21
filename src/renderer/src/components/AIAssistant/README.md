# AIAssistant Component Structure

## 📁 Folder Organization

```
AIAssistant/
├── AIAssistantPanel.tsx      # Main container component
├── index.ts                  # Barrel exports for external use
│
├── panels/                   # Feature-specific panels
│   ├── ReminderIntelligencePanel.tsx
│   └── ReportInsightsPanel.tsx
│
├── components/               # Core functional components
│   ├── AIContextualChat.tsx        # Chat interface
│   └── AIProcessingDashboard.tsx   # Processing status display
│
└── ui/                       # Reusable UI elements
    ├── AIContextBar.tsx      # Context information bar
    └── ResizeHandle.tsx      # Panel resize control
```

## 🏗️ Architecture

### Main Component

- **AIAssistantPanel**: The primary container that orchestrates all sub-components and manages the overall panel state.

### Panels (Feature-Specific Views)

- **ReminderIntelligencePanel**: Manages reminder-related AI features
- **ReportInsightsPanel**: Displays AI-generated insights from reports

### Components (Core Functionality)

- **AIContextualChat**: Interactive chat interface for AI conversations
- **AIProcessingDashboard**: Shows real-time AI processing status and analytics

### UI Elements (Reusable)

- **AIContextBar**: Displays contextual information about the current AI session
- **ResizeHandle**: Allows users to resize the assistant panel

## 🔌 Usage

Import from the main index:

```typescript
import { AIAssistantPanel } from '@/components/AIAssistant';
```

Or import specific components:

```typescript
import {
  ReminderIntelligencePanel,
  AIContextualChat,
} from '@/components/AIAssistant';
```

## 🎯 Component Responsibilities

1. **AIAssistantPanel**:
   - Manages panel state and view switching
   - Handles AI service connections
   - Coordinates between different panels

2. **Feature Panels**:
   - Self-contained feature implementations
   - Handle their own data fetching and state
   - Communicate with parent via props/callbacks

3. **Components**:
   - Reusable across different panels
   - Focus on specific functionality
   - Stateless when possible

4. **UI Elements**:
   - Pure presentational components
   - Highly reusable
   - No business logic

## 🔄 Data Flow

```
App.tsx
  └── AIAssistantPanel
      ├── AIContextBar (UI)
      ├── Panel Selection Logic
      │   ├── ReminderIntelligencePanel
      │   └── ReportInsightsPanel
      ├── AIContextualChat (Component)
      ├── AIProcessingDashboard (Component)
      └── ResizeHandle (UI)
```

## 🚀 Activation

The AI Assistant is activated via:

- Clicking the Brain icon (🧠) in the toolbar
- State managed by `aiAssistantOpen` in App.tsx
- Toggle function: `toggleAiAssistant()`
