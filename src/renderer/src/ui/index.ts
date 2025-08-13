export { Button } from './Button';
export { Input } from './Input';
export { Select, SelectItem } from './Select';
export { SelectTrigger, SelectValue, SelectContent } from './SelectComponents';
export { Switch } from './Switch';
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
} from '../ui/DropdownMenu';

export { Avatar, AvatarImage, AvatarFallback } from '../ui/Avatar';
export {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
} from '../ui/Dialog';
export { Popover, PopoverTrigger, PopoverContent } from '../ui/Popover';
export {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
  SimpleTooltip,
} from '../ui/Tooltip';
export { Checkbox } from '../ui/Checkbox';
export { Label } from '../ui/Label';
export { RadioGroup, RadioGroupItem } from '../ui/RadioGroup';
export { Separator } from '../ui/Separator';

// Additional wrappers re-exported for consolidation
export { Progress } from '../ui/Progress';
export { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
export { Alert, AlertDescription, AlertTitle } from '../ui/Alert';
export { Textarea } from '../ui/Textarea';
export { DateRangePicker } from '../ui/DateRangePicker';

// Forms
export {
  FormItem,
  FormLabel,
  FormMessage,
  FormControl,
  FormDescription,
} from '../ui/Form';

// Tables and shared table UI
export { VirtualizedDataTable } from '../ui/VirtualizedDataTable';
export { DataTableToolbar } from '../ui/DataTableToolbar';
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
} from '../ui/TableShared';
export type { TableColumn } from '../ui/TableShared';

export { default as ConfirmationModal } from '../ui/ConfirmationModal';
