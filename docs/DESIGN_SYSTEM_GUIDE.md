# Design System Guide

This guide explains the clean, minimal design system implemented in PersonalFlow, using shadcn components through barrel exports.

## 🎨 Design Principles

### Minimal & Clean
- **Consistent spacing**: 4px base unit system
- **Uniform typography**: Inter font family with clear hierarchy
- **Subtle colors**: Warm, neutral palette with blue accents
- **Consistent borders**: 0.625rem base radius with variants

### Accessibility First
- **High contrast**: WCAG AA compliant color combinations
- **Focus indicators**: Clear focus rings for keyboard navigation (built into shadcn)
- **Semantic colors**: Meaningful color usage (destructive, success, etc.)
- **Responsive**: Works across different screen sizes

## 🎯 Color System

### Light Theme Colors
```css
/* Primary colors */
--color-background: #fefefe
--color-foreground: #3c2f2a
--color-primary: #3c2f2a
--color-primary-foreground: #fefefe

/* Secondary colors */
--color-secondary: #f7f5f3
--color-secondary-foreground: #3c2f2a
--color-muted: #f1efed
--color-muted-foreground: #8b7355

/* Action colors */
--color-blue-primary: #3b82f6
--color-blue-primary-foreground: #ffffff
--color-blue-secondary: #dbeafe
--color-blue-accent: #eff6ff

/* State colors */
--color-destructive: #d4183d
--color-destructive-foreground: #ffffff
```

### Dark Theme Colors
```css
/* Primary colors */
--color-background: #1a1612
--color-foreground: #f5f1eb
--color-primary: #f5f1eb
--color-primary-foreground: #2d251f

/* Action colors */
--color-blue-primary: #60a5fa
--color-blue-secondary: #1e3a8a
--color-blue-accent: #1e40af
```

### Shadcn Color Tokens
```css
/* Use these semantic tokens in your components */
bg-primary, text-primary-foreground
bg-secondary, text-secondary-foreground
bg-destructive, text-destructive-foreground
bg-muted, text-muted-foreground
border-input, ring-ring
```

## 📝 Typography

### Font Family
- **Primary**: Inter (400, 500, 600, 700 weights)
- **Fallback**: ui-sans-serif, system-ui, sans-serif

### Font Sizes
```css
--font-size: 14px (base)
text-xs: 0.75rem (12px)
text-sm: 0.875rem (14px)
text-base: 1rem (16px)
text-lg: 1.125rem (18px)
text-xl: 1.25rem (20px)
text-2xl: 1.5rem (24px)
text-3xl: 1.875rem (30px)
text-4xl: 2.25rem (36px)
```

### Font Weights
```css
--font-weight-normal: 400
--font-weight-medium: 500
--font-weight-semibold: 600
--font-weight-bold: 700
```

## 🔲 Border Radius

```css
--radius: 0.625rem (10px) - Base
--radius-sm: 0.375rem (6px)
--radius-md: 0.5rem (8px)
--radius-lg: 0.625rem (10px)
--radius-xl: 0.875rem (14px)
```

## 🧩 Component System

### Button Components

#### Basic Usage
```tsx
import { Button } from "@/components/ui";

<Button variant="default" size="default">Primary</Button>
<Button variant="secondary" size="default">Secondary</Button>
<Button variant="destructive" size="default">Delete</Button>
<Button variant="ghost" size="default">Ghost</Button>
<Button variant="outline" size="default">Outline</Button>
<Button variant="link">Link</Button>
```

#### Size Variants
```tsx
<Button variant="default" size="sm">Small</Button>
<Button variant="default" size="default">Medium</Button>
<Button variant="default" size="lg">Large</Button>
<Button variant="default" size="icon">Icon</Button>
```

#### Button Features
- **Consistent padding**: Built into shadcn variants
- **Hover states**: Smooth transitions with color changes
- **Focus indicators**: Clear focus rings for accessibility
- **Disabled states**: Opacity reduction for disabled buttons

### Card Components

#### Basic Usage
```tsx
import { Card, CardHeader, CardContent, CardFooter, CardTitle, CardDescription } from "@/components/ui";

<Card padding="md" elevation="sm">
  <CardHeader>
    <CardTitle>Card Title</CardTitle>
    <CardDescription>Card description</CardDescription>
  </CardHeader>
  <CardContent>
    <p>Card content goes here</p>
  </CardContent>
  <CardFooter>
    <Button variant="primary" size="sm">Action</Button>
  </CardFooter>
</Card>
```

#### Card Features
- **Consistent spacing**: Built into shadcn components
- **Padding options**: none, sm, md, lg
- **Elevation options**: none, sm, md
- **Header/Footer**: Optional sections with distinct styling
- **Background**: Uses card color token for proper theming

### Input Components

#### Basic Usage
```tsx
import { Input } from "@/components/ui";

<Input type="text" placeholder="Enter text..." />
<Input type="email" placeholder="Enter email..." />
<Input type="password" placeholder="Enter password..." />
```

#### Input Features
- **Focus states**: Clear focus indicators with ring color
- **Background**: Subtle background color for better UX
- **Border styling**: Consistent with design system
- **Typography**: Proper font size and weight

### Form Components

#### Basic Usage
```tsx
import { FormItem, FormLabel, FormControl, FormMessage, Input } from "@/components/ui";

<FormItem>
  <FormLabel>Email</FormLabel>
  <FormControl>
    <Input type="email" placeholder="Enter your email" />
  </FormControl>
  <FormMessage />
</FormItem>
```

#### Form Features
- **Proper structure**: FormItem > FormLabel + FormControl + FormMessage
- **Accessibility**: Built-in ARIA attributes
- **Validation**: FormMessage for error display
- **Consistent styling**: Matches design system

### Dialog Components

#### Basic Usage
```tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui";

<Dialog>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Dialog Title</DialogTitle>
      <DialogDescription>Dialog description</DialogDescription>
    </DialogHeader>
    <div>Dialog content here</div>
    <DialogFooter>
      <Button variant="outline">Cancel</Button>
      <Button variant="default">Confirm</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### Table Components

#### Basic Usage
```tsx
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHeaderCell } from "@/components/ui";

<Table>
  <TableHeader>
    <TableRow>
      <TableHeaderCell>Name</TableHeaderCell>
      <TableHeaderCell>Email</TableHeaderCell>
    </TableRow>
  </TableHeader>
  <TableBody>
    <TableRow>
      <TableCell>John Doe</TableCell>
      <TableCell>john@example.com</TableCell>
    </TableRow>
  </TableBody>
</Table>
```

#### Table Features
- **Hover states**: Built into shadcn components
- **Selection states**: Built into shadcn components
- **Header styling**: Proper typography and spacing
- **Consistent spacing**: Built into shadcn components

### Badge Components

#### Basic Usage
```tsx
import { Badge } from "@/components/ui";

<Badge variant="default">Default</Badge>
<Badge variant="secondary">Secondary</Badge>
<Badge variant="destructive">Destructive</Badge>
```

#### Badge Features
- **Pill shape**: Rounded corners for modern look
- **Small text**: Built into shadcn components
- **Color variants**: Default, secondary, destructive
- **Consistent padding**: Built into shadcn components

## 🎨 Utility Classes

### Color Utilities
```tsx
// Use shadcn color tokens instead of utility classes
<div className="bg-primary text-primary-foreground">Primary background</div>
<div className="bg-secondary text-secondary-foreground">Secondary background</div>
<div className="bg-destructive text-destructive-foreground">Destructive background</div>
```

### Sidebar Utilities
```tsx
// Use semantic color tokens
<div className="bg-sidebar text-sidebar-foreground">Sidebar background</div>
<div className="bg-sidebar-accent text-sidebar-accent-foreground">Sidebar accent</div>
```

### Animation Utilities
```tsx
<div className="animate-fade-in">Fade in animation</div>
<div className="animate-slide-in">Slide in animation</div>
<div className="animate-slide-out">Slide out animation</div>
```

## 🌙 Dark Mode

### Automatic Dark Mode
The design system automatically supports dark mode using the `dark` class:

```tsx
// In your root component
<html className="dark">
  {/* Dark theme will be applied */}
</html>
```

### Dark Mode Features
- **Automatic color switching**: All colors adapt to dark theme
- **Proper contrast**: Maintains accessibility in dark mode
- **Consistent theming**: All components work in both themes
- **Smooth transitions**: No jarring color changes

## 📱 Responsive Design

### Breakpoint System
```css
/* Mobile first approach */
sm: 640px
md: 768px
lg: 1024px
xl: 1280px
2xl: 1536px
```

### Responsive Utilities
```tsx
<div className="p-4 md:p-6 lg:p-8">Responsive padding</div>
<div className="text-sm md:text-base lg:text-lg">Responsive text</div>
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3">Responsive grid</div>
```

## 🎯 Best Practices

### Component Usage
1. **Use barrel exports**: Import from `@/components/ui`
2. **Use proper variants**: Leverage shadcn component variants
3. **Follow hierarchy**: Use proper heading levels and font weights
4. **Consider accessibility**: Built into shadcn components

### Color Usage
1. **Use design tokens**: Always use shadcn color tokens, not hardcoded colors
2. **Maintain contrast**: Ensure text meets WCAG AA standards
3. **Be semantic**: Use destructive colors only for destructive actions
4. **Test in both themes**: Verify colors work in light and dark modes

### Typography
1. **Use proper hierarchy**: h1 > h2 > h3 > h4 for headings
2. **Maintain line height**: Use the provided line-height values
3. **Choose appropriate weights**: Use medium (500) for labels, normal (400) for body text
4. **Keep it readable**: Don't go smaller than 0.75rem (12px)

## 🔧 Customization

### Adding New Colors
```css
@theme {
  --color-custom: #your-color;
  --color-custom-foreground: #your-foreground;
}
```

### Adding New Components
```tsx
// Create new shadcn-style components
import { cn } from "@/lib/utils";

export const CustomComponent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    variant?: 'default' | 'secondary';
  }
>(({ className, variant = 'default', ...props }, ref) => {
  return (
    <div
      ref={ref}
      className={cn(
        'base-styles',
        variant === 'default' && 'default-variant-styles',
        variant === 'secondary' && 'secondary-variant-styles',
        className
      )}
      {...props}
    />
  );
});
```

### Adding New Utilities
```css
@layer utilities {
  .custom-utility {
    /* Your utility styles */
  }
}
```

## 📋 Migration Guide

### From Old System
1. **Replace old button classes**: `button-primary` → `<Button variant="default">`
2. **Update color references**: Use shadcn color tokens instead of hardcoded colors
3. **Standardize spacing**: Use the 4px base unit system
4. **Update typography**: Use the new font size and weight system

### Common Patterns
```tsx
// Old
<button className="button-primary">Click me</button>

// New
import { Button } from "@/components/ui";
<Button variant="default" size="default">Click me</Button>
```

### Import Patterns
```tsx
// Old - individual imports
import { Button } from './ui/button';
import { Input } from './ui/input';

// New - barrel exports
import { Button, Input } from "@/components/ui";
```

## 📚 Available Components

### Core Components
- **Button** (variants: default, destructive, outline, secondary, ghost, link)
- **Input** (with proper focus states)
- **Card** (with padding and elevation options)
- **Badge** (variants: default, secondary, destructive)
- **Avatar** (with fallback support)

### Form Components
- **Select** (with groups and separators)
- **Checkbox**
- **RadioGroup**
- **Switch**
- **Label**
- **FormItem, FormLabel, FormControl, FormMessage**

### Overlay Components
- **Dialog** (with header, content, footer)
- **Popover** (with trigger and content)
- **Tooltip** (with provider and content)
- **DropdownMenu** (with all variants)

### Data Display
- **Table** (with header, body, rows, cells)
- **VirtualizedDataTable** (for large datasets)
- **DataTableToolbar** (with search and filters)
- **TablePagination, TableLoadingState, etc.**

### Utility Components
- **Separator**
- **Progress**
- **Tabs** (with content, list, trigger)
- **Alert** (with title and description)
- **Textarea**
- **DateRangePicker**

This design system provides a clean, consistent foundation for building beautiful and accessible user interfaces in PersonalFlow using shadcn components.
