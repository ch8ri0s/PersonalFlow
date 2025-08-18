# ContactModal - New Workflow-based Contact Creation

## Status: NOT YET INTEGRATED

This is a new implementation of the contact creation modal with a workflow-based approach. It is NOT currently the default modal used in the application.

## Current Default Modal
The application currently uses `UnifiedAddContactModal` located at:
- `/src/renderer/src/components/UnifiedAddContactModal.tsx`

## Integration Requirements

To make this the new default modal:

1. **Replace UnifiedAddContactModal imports** in:
   - `/src/renderer/src/pages/Contacts.tsx`
   - Any other components using the modal

2. **Update the API contract** to match existing expectations:
   ```tsx
   // Current UnifiedAddContactModal props
   interface UnifiedContactModalProps {
     open: boolean;
     onOpenChange: (open: boolean) => void;
     onSubmit: (data: any) => void;
     mode?: 'create' | 'update';
     initialData?: any;
     enrichmentData?: any;
     source?: string;
     loading?: boolean;
     onDraftSave?: (data: any) => void;
     suggestionData?: any;
   }
   
   // New ContactModal props (simplified)
   interface ContactModalProps {
     mode: 'create' | 'update';
     open: boolean;
     onOpenChange: (open: boolean) => void;
     onSubmit: (data: any) => void;
     initialData?: any;
     initialStep?: number;
   }
   ```

3. **Ensure compatibility** with existing data flow:
   - Support enrichmentData and suggestionData
   - Handle draft saving if needed
   - Support source tracking

## Design System Alignment

### Tailwind CSS v4 ✅
- Project uses Tailwind CSS v4.1.12
- Components use Tailwind classes correctly

### shadcn/ui Components ⚠️
- Most components properly imported from shadcn
- Some components (Progress, Textarea) use local implementations
- Should verify these follow shadcn design patterns

### Visual Design
- Uses consistent spacing and typography
- Follows card-based layout patterns
- Implements proper dark mode support (if configured)

## Architecture Differences

### Current UnifiedAddContactModal
- Section-based approach (all fields visible)
- Inline duplicate detection
- Single-step submission

### New ContactModal  
- Step-based workflow (progressive disclosure)
- Dedicated deduplication step with visual feedback
- Company extraction and knowledge graph integration
- Post-processing for relationship management

## Migration Path

1. **Phase 1: Feature Flag**
   ```tsx
   const useNewContactModal = settings.get('features.newContactModal', false);
   const ModalComponent = useNewContactModal ? ContactModal : UnifiedAddContactModal;
   ```

2. **Phase 2: Gradual Rollout**
   - Test with internal users
   - Gather feedback on workflow approach
   - Refine based on usage patterns

3. **Phase 3: Full Migration**
   - Update all imports
   - Remove old modal
   - Update documentation

## Benefits of New Implementation

1. **Better UX**: Progressive disclosure reduces cognitive load
2. **Smarter Deduplication**: Visual feedback and merge capabilities
3. **Knowledge Graph Integration**: Automatic relationship tracking
4. **Reusable Architecture**: Same component for create and update
5. **Test Coverage**: Comprehensive TDD approach

## Next Steps

To make this the default modal:
1. Add adapter layer for backward compatibility
2. Update Contacts.tsx to use new modal
3. Test with existing workflows
4. Update documentation