# License Headers

## Open Source Files (MIT License)

For all open source files, add this header:

```typescript
/**
 * PersonalFlow CRM - Open Source Core
 * 
 * Copyright (c) 2024 PersonalFlow Team
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
```

## Premium Files (Commercial License)

For premium/proprietary files, add this header:

```typescript
/**
 * PersonalFlow CRM - Premium Features
 * 
 * Copyright (c) 2024 PersonalFlow Team
 * 
 * This software and associated documentation files (the "Software") are proprietary
 * and confidential. Unauthorized copying, distribution, or use of this Software
 * is strictly prohibited.
 * 
 * This Software is licensed under the PersonalFlow Commercial License Agreement.
 * For licensing terms and conditions, please contact sales@personalflow.com
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
```

## Implementation Guidelines

### File Organization
```
src/
├── core/                    # Open source core features
│   ├── contacts/           # Basic contact management
│   ├── database/           # Local database and encryption
│   ├── ui/                 # Core UI components
│   └── utils/              # Shared utilities
├── premium/                # Premium features (commercial)
│   ├── ai/                 # Advanced AI features
│   ├── cloud/              # Cloud sync and backup
│   ├── integrations/       # Premium integrations
│   └── enterprise/         # Enterprise features
└── shared/                 # Shared types and interfaces
```

### License Enforcement
- Use build-time feature flags to include/exclude premium features
- Implement license validation for premium features
- Clear separation between open source and proprietary code
- Proper attribution for all dependencies

### Development Workflow
1. Develop core features in open source
2. Implement premium features in separate modules
3. Use dependency injection for feature toggling
4. Maintain clear API boundaries between core and premium
