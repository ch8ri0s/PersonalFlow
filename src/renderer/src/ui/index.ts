// SPDX-License-Identifier: EUPL-1.2
export { Button } from './shadcn/button';
export { Input } from './shadcn/input';
export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
} from './shadcn/select';
export { Switch } from './shadcn/switch';
export { Badge } from './shadcn/badge';
export { Skeleton } from './shadcn/skeleton';
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from './shadcn/card';

// Radix wrappers (migrating here as single source)
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from './shadcn/dropdown-menu';

export { Avatar, AvatarImage, AvatarFallback } from './Avatar';
export {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from './shadcn/dialog';
export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from './shadcn/alert-dialog';
export { Popover, PopoverTrigger, PopoverContent } from './Popover';
export {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
  TooltipKbd,
  SimpleTooltip,
  SHELL_TOOLTIP_OFFSET,
  TOPBAR_TOOLTIP_OFFSET,
} from './Tooltip';
export type { TooltipContentVariant } from './Tooltip';
export { Checkbox } from './shadcn/checkbox';
export { Label } from './shadcn/label';
export { RadioGroup, RadioGroupItem } from './RadioGroup';
export { Separator } from './shadcn/separator';

// Additional wrappers re-exported for consolidation
export { Progress } from './shadcn/progress';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';
export { Alert, AlertDescription, AlertTitle } from './Alert';
export {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from './shadcn/collapsible';
export { Textarea } from './shadcn/textarea';
export { ScrollArea, ScrollBar } from './shadcn/scroll-area';
export { DateRangePicker } from './DateRangePicker';

// Rich text editor
export { TiptapEditor } from './TiptapEditor';

// Forms
export {
  FormItem,
  FormLabel,
  FormMessage,
  FormControl,
  FormDescription,
} from './Form';

// Tables and shared table UI
export { VirtualizedDataTable } from './VirtualizedDataTable';
export { DataTableToolbar } from './DataTableToolbar';
export {
  TableContainer,
  Table,
  TableSearchBar,
  TablePagination,
  TableLoadingState,
  TableErrorState,
  TableEmptyState,
  TableFooter,
  TableHeader,
  FilterTag,
} from './TableShared';
export type { TableColumn } from './TableShared';

export { default as ConfirmationModal } from './ConfirmationModal';
