// SPDX-License-Identifier: EUPL-1.2
// Legacy UI index: re-export design-system atoms via shim and keep local wrappers
export * from './atoms';

// Re-export everything from the main UI barrel
export {
  // Overlays
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
  DialogClose,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
  SimpleTooltip,

  // Components
  Avatar,
  AvatarImage,
  AvatarFallback,
  Button,
  Input,
  Textarea,
  Progress,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Checkbox,
  RadioGroup,
  RadioGroupItem,
  Label,
  Separator,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,

  // Tables
  VirtualizedDataTable,
  DataTableToolbar,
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

  // Modal
  ConfirmationModal,
} from '../../ui/index';

// Local components
export { EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';

// Re-export types
export type { TableColumn } from '../../ui/index';
