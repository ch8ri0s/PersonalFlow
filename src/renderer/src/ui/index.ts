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
export { Badge } from './Badge';
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from './Card';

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
export { Popover, PopoverTrigger, PopoverContent } from './Popover';
export {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
  SimpleTooltip,
} from './Tooltip';
export { Checkbox } from './shadcn/checkbox';
export { Label } from './Label';
export { RadioGroup, RadioGroupItem } from './RadioGroup';
export { Separator } from './Separator';

// Additional wrappers re-exported for consolidation
export { Progress } from './Progress';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';
export { Alert, AlertDescription, AlertTitle } from './Alert';
export { Textarea } from './Textarea';
export { DateRangePicker } from './DateRangePicker';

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
