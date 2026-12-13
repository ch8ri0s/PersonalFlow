# AIAssistant — the chat

What is left of the AI assistant is the chat that `AiChatSidebar` renders:
`AIContextualChat` and its parts.

```
AIAssistant/
├── index.ts                  # Barrel: AIContextualChat
├── components/               # AIContextualChat, ChatInput, ChatMessage, preview cards
│   └── utils/                # Query suggestions, response generation
├── hooks/                    # useChatMessages and its flow/IPC/persistence helpers
└── utils/                    # intentClassifier
```

The page-aware `AIAssistantPanel` overlay and its non-chat modes (contact and
company intelligence, Gmail suggestions and sync, report insights, processing
dashboard) never had a mount site after story 38-5 and were deleted in DW-151.
The `/suggestions` inbox is the in-app Gmail scan entry point.
