/**
 * WorkflowStep - Chain of Responsibility Pattern
 *
 * Abstract base class for workflow steps that can be chained together
 * to process complex contact workflows.
 */

import { ServiceResult } from '../../../types/services';
import { logger } from '../../../utils/logger';

export interface WorkflowContext {
  data: any;
  metadata: {
    stepName?: string;
    startTime?: number;
    errors?: Array<{ step: string; error: string }>;
    [key: string]: any;
  };
}

export abstract class WorkflowStep<TInput = any, TOutput = any> {
  protected nextStep: WorkflowStep<any, any> | null = null;

  constructor(protected name: string) {}

  /**
   * Set the next step in the chain
   */
  setNext(step: WorkflowStep<any, any>): WorkflowStep<any, any> {
    this.nextStep = step;
    return step;
  }

  /**
   * Execute this step and optionally continue to the next
   */
  async execute(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const startTime = Date.now();
    context.metadata.stepName = this.name;
    context.metadata.startTime = startTime;

    logger.debug(`Executing workflow step: ${this.name}`, {
      contextData: context.data,
    });

    try {
      // Process this step
      const result = await this.process(context);

      if (!result.success) {
        // Record error but don't necessarily stop the chain
        if (!context.metadata.errors) {
          context.metadata.errors = [];
        }
        context.metadata.errors.push({
          step: this.name,
          error: result.error || 'Unknown error',
        });

        // Check if we should continue on error
        if (!this.shouldContinueOnError()) {
          return result;
        }
      }

      // Log step completion
      const duration = Date.now() - startTime;
      logger.debug(`Completed workflow step: ${this.name}`, {
        duration,
        success: result.success,
      });

      // Pass to next step if it exists and this step succeeded
      if (this.nextStep && result.success) {
        return this.nextStep.execute(result.data!);
      }

      return result;
    } catch (error) {
      logger.error(`Error in workflow step: ${this.name}`, { error });
      throw error;
    }
  }

  /**
   * Process the actual step logic - must be implemented by subclasses
   */
  protected abstract process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>>;

  /**
   * Determine if the chain should continue even if this step fails
   */
  protected shouldContinueOnError(): boolean {
    return false;
  }

  /**
   * Validate the context before processing
   */
  protected validateContext(context: WorkflowContext): boolean {
    return context && context.data !== undefined;
  }
}
