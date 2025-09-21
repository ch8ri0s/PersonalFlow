import Stripe from 'stripe';
import { logger, logError } from '../utils/logger';
import path from 'path';
import fs from 'fs';
import { app, shell } from 'electron';
import { PaymentService as PaymentServiceType, ServiceResult } from '../types/services';
import { ErrorMigrationHelpers } from '../utils/modernErrorHandling';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';

interface SubscriptionData {
  active: boolean;
  customerId?: string;
  subscriptionId?: string;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
  lastUpdated?: Date;
  [key: string]: any;
}

/**
 * Service for handling payments and subscriptions via Stripe
 */
export default class PaymentService implements PaymentServiceType {
  private settingsService: any;
  private _initialized: boolean;
  private stripe: Stripe | null;
  private stripePublicKey: string | null;
  private stripeSecretKey: string | null;
  private productId: string | null;
  private priceId: string | null;
  private planDetails: any | null;
  private subscriptionDataPath: string;

  /**
   * Initialize the payment service
   * @param settingsService - The settings service instance
   */
  constructor(settingsService: any) {
    this.settingsService = settingsService;
    this._initialized = false;
    this.stripe = null;
    this.stripePublicKey = null;
    this.stripeSecretKey = null;
    this.productId = null;
    this.priceId = null;
    this.planDetails = null;

    // Initialize subscriptionDataPath lazily to avoid calling app.getPath before app is ready
    this.subscriptionDataPath = '';
  }

  /**
   * Get the subscription data path, initializing it if needed
   */
  private getSubscriptionDataPath(): string {
    if (!this.subscriptionDataPath) {
      this.subscriptionDataPath = path.join(
        app.getPath('userData'),
        'subscription.json'
      );
    }
    return this.subscriptionDataPath;
  }

  /**
   * Initialize the payment service with Stripe credentials
   */
  async initialize(): Promise<void> {
    if (this._initialized) {
      return;
    }

    try {
      const settings = await this.settingsService.getAll();
      if (!settings.stripeSecretKey) {
        logger.warn(
          'Stripe API key not configured. Payment service will not be fully functional.'
        );
        this._initialized = false;
        return;
      }

      this.stripe = new Stripe(settings.stripeSecretKey, {
        apiVersion: '2025-08-27.basil',
      });

      this._initialized = true;
      logger.info('Payment service initialized successfully');
    } catch (error) {
      logError('Failed to initialize payment service:', error);
      throw error;
    }
  }

  /**
   * Get the current subscription status
   * @returns ServiceResult with subscription status and details
   */
  async getSubscriptionStatus(): Promise<ServiceResult<{
    active: boolean;
    plan: string;
    subscriptionId?: string;
    currentPeriodEnd?: Date;
    cancelAtPeriodEnd?: boolean;
    customerId?: string;
    priceId?: string;
    message?: string;
  }>> {
    try {
      // Load subscription data from file
      const subscriptionData = await this.loadSubscriptionData();

      // If we have a customer ID and Stripe is initialized, check subscription on Stripe
      if (subscriptionData.customerId && this.stripe) {
        try {
          const customer = await this.stripe!.customers.retrieve(
            subscriptionData.customerId,
            {
              expand: ['subscriptions'],
            }
          );

          if ('deleted' in customer && customer.deleted) {
            return ServiceResultBuilder.success({
              active: false,
              plan: 'free',
              message: 'Customer account deleted',
            });
          }

          // Check if customer has an active subscription
          if (
            'subscriptions' in customer &&
            customer.subscriptions &&
            customer.subscriptions.data &&
            customer.subscriptions.data.length > 0
          ) {
            const latestSubscription = customer.subscriptions.data[0];

            return ServiceResultBuilder.success({
              active: latestSubscription.status === 'active',
              plan: 'premium',
              subscriptionId: latestSubscription.id,
              currentPeriodEnd: new Date(
                (latestSubscription as any).current_period_end * 1000
              ),
              cancelAtPeriodEnd: latestSubscription.cancel_at_period_end,
              customerId: customer.id,
              // BUG FIX: Safe array access to prevent runtime errors
              priceId: latestSubscription.items.data?.[0]?.price?.id || 'unknown',
            });
          }
        } catch (stripeError) {
          logError('Error fetching subscription from Stripe:', stripeError);
        }
      }

      // Return local subscription data if can't check with Stripe
      return ServiceResultBuilder.success({
        active: subscriptionData.active || false,
        plan: subscriptionData.active ? 'premium' : 'free',
        currentPeriodEnd: subscriptionData.currentPeriodEnd || undefined,
        message: this.stripe
          ? 'No active subscription found'
          : 'Running in offline mode',
      });
    } catch (error) {
      logError('Error getting subscription status:', error);
      return ServiceResultBuilder.fromError(error, 'Failed to get subscription status');
    }
  }

  /**
   * Create a checkout session and redirect to Stripe checkout
   * @returns ServiceResult with the URL to redirect to for checkout
   */
  async createCheckoutSession(): Promise<ServiceResult<string>> {
    const stripeCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'createCheckoutSession' }
    );
    if (typeof stripeCheck === 'object' && 'error' in stripeCheck) {
      throw new Error(stripeCheck.error!);
    }

    try {
      // Load existing subscription data
      const subscriptionData = await this.loadSubscriptionData();

      // Set success and cancel URLs
      const successUrl = 'personalflow://payment/success';
      const cancelUrl = 'personalflow://payment/cancel';

      // Create the session
      const session = await this.stripe!.checkout.sessions.create({
        payment_method_types: ['card'],
        customer: subscriptionData.customerId || undefined,
        line_items: [
          {
            price: this.priceId || '',
            quantity: 1,
          },
        ],
        mode: 'subscription',
        success_url: successUrl,
        cancel_url: cancelUrl,
      });

      return ServiceResultBuilder.success(session.url || '');
    } catch (error) {
      logError('Error creating checkout session:', error);
      return ServiceResultBuilder.fromError(error, 'Failed to create checkout session');
    }
  }

  /**
   * Open the customer portal for managing subscription
   * @returns The URL to the customer portal
   */
  async openCustomerPortal(): Promise<string> {
    const stripeInitCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'openCustomerPortal' }
    );
    if (typeof stripeInitCheck === 'object' && 'error' in stripeInitCheck) {
      throw new Error(stripeInitCheck.error!);
    }

    try {
      const subscriptionData = await this.loadSubscriptionData();

      const customerIdCheck = ErrorMigrationHelpers.requireParam(
        subscriptionData.customerId,
        'Customer ID',
        { service: 'PaymentService', operation: 'openCustomerPortal' }
      );
      if (typeof customerIdCheck === 'object' && 'error' in customerIdCheck) {
        throw new Error(customerIdCheck.error!);
      }

      // Create a portal session
      const returnUrl = 'personalflow://settings';
      const session = await this.stripe!.billingPortal.sessions.create({
        customer: subscriptionData.customerId!,
        return_url: returnUrl,
      });

      // Open the portal URL in the default browser
      shell.openExternal(session.url);

      return session.url;
    } catch (error) {
      logError('Error opening customer portal:', error);
      throw error;
    }
  }

  /**
   * Handle successful payment and subscription activation
   * @param sessionId - The Stripe checkout session ID
   */
  async handleSubscriptionSuccess(sessionId: string): Promise<any> {
    const stripeSessionCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'handleSubscriptionSuccess' }
    );
    if (
      typeof stripeSessionCheck === 'object' &&
      'error' in stripeSessionCheck
    ) {
      throw new Error(stripeSessionCheck.error!);
    }

    try {
      // Retrieve the session from Stripe
      const session = await this.stripe!.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription', 'customer'],
      });

      const sessionIdCheck = ErrorMigrationHelpers.requireParam(
        session,
        'Session ID',
        { service: 'PaymentService', operation: 'handleSubscriptionSuccess' }
      );
      if (typeof sessionIdCheck === 'object' && 'error' in sessionIdCheck) {
        throw new Error(sessionIdCheck.error!);
      }

      // Update local subscription data
      const subscriptionData: SubscriptionData = {
        active: true,
        customerId:
          typeof session.customer === 'string'
            ? session.customer
            : session.customer?.id,
        subscriptionId:
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription?.id,
        currentPeriodEnd: new Date(),
        cancelAtPeriodEnd: false,
        lastUpdated: new Date(),
      };

      // If subscription is an object, get more data
      if (session.subscription && typeof session.subscription !== 'string') {
        subscriptionData.currentPeriodEnd = new Date(
          (session.subscription as any).current_period_end * 1000
        );
        subscriptionData.cancelAtPeriodEnd =
          session.subscription.cancel_at_period_end;
      }

      // Save subscription data
      await this.saveSubscriptionData(subscriptionData);

      return subscriptionData;
    } catch (error) {
      logError('Error handling subscription success:', error);
      throw error;
    }
  }

  /**
   * Check if a feature is available based on subscription status
   * @param featureName - The name of the feature to check
   * @returns Whether the feature is available
   */
  async isFeatureAvailable(featureName: string): Promise<boolean> {
    try {
      const subscriptionResult = await this.getSubscriptionStatus();
      if (!subscriptionResult.success) {
        logger.warn('Failed to get subscription status, defaulting to free features');
        return ['basic_contacts', 'local_storage', 'basic_reminders'].includes(featureName);
      }
      
      const subscriptionStatus = subscriptionResult.data;

      // Define feature availability for different plans
      const freeFeatures = [
        'basic_contacts',
        'local_storage',
        'basic_reminders',
      ];

      const premiumFeatures = [
        ...freeFeatures,
        'unlimited_contacts',
        'cloud_sync',
        'linkedin_enrichment',
        'ai_templates',
        'advanced_reporting',
        'data_export',
      ];

      // Check if the feature is available for the current plan
      if (subscriptionStatus!.plan === 'premium' && subscriptionStatus!.active) {
        return premiumFeatures.includes(featureName);
      } else {
        return freeFeatures.includes(featureName);
      }
    } catch (error) {
      logError('Error checking feature availability:', error);
      // Default to basic features on error
      return ['basic_contacts', 'local_storage', 'basic_reminders'].includes(
        featureName
      );
    }
  }

  /**
   * Get available subscription plans
   * @returns List of available plans
   */
  async getPlans(): Promise<any[]> {
    try {
      if (!this.stripe) {
        // Return basic plan info if Stripe is not initialized
        return [
          {
            id: 'free',
            name: 'Free',
            description: 'Basic contact management',
            price: 0,
            interval: null,
            features: [
              'Up to 100 contacts',
              'Basic notes',
              'Simple reminders',
              'Local storage only',
            ],
          },
          {
            id: 'premium',
            name: 'Premium',
            description: 'Advanced features and sync',
            price: 9.99,
            interval: 'month',
            features: [
              'Unlimited contacts',
              'Cloud synchronization',
              'LinkedIn enrichment',
              'AI-generated templates',
              'Advanced reporting',
              'Data export',
            ],
          },
        ];
      }

      // If Stripe is initialized, fetch real products and prices
      const products = await this.stripe!.products.list({
        active: true,
        expand: ['data.default_price'],
      });

      // Format products into plans
      return products.data.map((product) => {
        const price = product.default_price as Stripe.Price;
        return {
          id: product.id,
          name: product.name,
          description: product.description,
          price: price.unit_amount ? price.unit_amount / 100 : 0,
          interval:
            price.type === 'recurring' ? price.recurring?.interval : null,
          intervalCount:
            price.type === 'recurring' ? price.recurring?.interval_count : null,
          currency: price.currency,
          features: (product as any).features
            ? (product as any).features.map((f: any) => f.name)
            : [],
        };
      });
    } catch (error) {
      logError('Error getting subscription plans:', error);
      // Return basic plan info on error
      return [
        {
          id: 'free',
          name: 'Free',
          description: 'Basic contact management',
          price: 0,
          interval: null,
          features: [
            'Up to 100 contacts',
            'Basic notes',
            'Simple reminders',
            'Local storage only',
          ],
        },
        {
          id: 'premium',
          name: 'Premium',
          description: 'Advanced features and sync',
          price: 9.99,
          interval: 'month',
          features: [
            'Unlimited contacts',
            'Cloud synchronization',
            'LinkedIn enrichment',
            'AI-generated templates',
            'Advanced reporting',
            'Data export',
          ],
        },
      ];
    }
  }

  /**
   * Load subscription data from file
   * @returns The subscription data
   */
  async loadSubscriptionData(): Promise<SubscriptionData> {
    try {
      const subscriptionDataPath = this.getSubscriptionDataPath();
      if (fs.existsSync(subscriptionDataPath)) {
        const data = JSON.parse(
          fs.readFileSync(subscriptionDataPath, 'utf8')
        );

        // Convert string dates to Date objects
        if (
          data.currentPeriodEnd &&
          typeof data.currentPeriodEnd === 'string'
        ) {
          data.currentPeriodEnd = new Date(data.currentPeriodEnd);
        }

        if (data.lastUpdated && typeof data.lastUpdated === 'string') {
          data.lastUpdated = new Date(data.lastUpdated);
        }

        return data;
      }

      return { active: false };
    } catch (error) {
      logError('Error loading subscription data:', error);
      return { active: false };
    }
  }

  /**
   * Save subscription data to file
   * @param data - The subscription data to save
   */
  async saveSubscriptionData(data: SubscriptionData): Promise<void> {
    try {
      fs.writeFileSync(
        this.getSubscriptionDataPath(),
        JSON.stringify(data, null, 2),
        'utf8'
      );
    } catch (error) {
      logError('Error saving subscription data:', error);
      throw error;
    }
  }

  /**
   * Create a subscription directly
   * @param customerId - The Stripe customer ID
   * @param priceId - The Stripe price ID
   * @returns ServiceResult with the subscription
   */
  async createSubscription(customerId: string, priceId: string): Promise<ServiceResult<any>> {
    const stripeSubscriptionCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'createSubscription' }
    );
    if (
      typeof stripeSubscriptionCheck === 'object' &&
      'error' in stripeSubscriptionCheck
    ) {
      throw new Error(stripeSubscriptionCheck.error!);
    }

    try {
      const subscription = await this.stripe!.subscriptions.create({
        customer: customerId,
        items: [{ price: priceId }],
        payment_behavior: 'default_incomplete',
        expand: ['latest_invoice.payment_intent'],
      });

      return ServiceResultBuilder.success(subscription);
    } catch (error) {
      logError('Error creating subscription:', error);
      return ServiceResultBuilder.fromError(error, 'Failed to create subscription');
    }
  }

  /**
   * Cancel a subscription
   * @param subscriptionId - The Stripe subscription ID
   * @returns ServiceResult with the canceled subscription
   */
  async cancelSubscription(subscriptionId: string): Promise<ServiceResult<any>> {
    const stripeCancelCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'cancelSubscription' }
    );
    if (typeof stripeCancelCheck === 'object' && 'error' in stripeCancelCheck) {
      throw new Error(stripeCancelCheck.error!);
    }

    try {
      const subscription =
        await this.stripe!.subscriptions.cancel(subscriptionId);

      // Update local subscription data
      const subscriptionData = await this.loadSubscriptionData();
      subscriptionData.active = false;
      subscriptionData.lastUpdated = new Date();
      await this.saveSubscriptionData(subscriptionData);

      return ServiceResultBuilder.success(subscription);
    } catch (error) {
      logError('Error canceling subscription:', error);
      return ServiceResultBuilder.fromError(error, 'Failed to cancel subscription');
    }
  }

  /**
   * Create a customer in Stripe
   * @param email - The customer's email
   * @param name - The customer's name
   * @returns The created customer
   */
  async createCustomer(email: string, name: string): Promise<any> {
    const stripeCustomerCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'createCustomer' }
    );
    if (
      typeof stripeCustomerCheck === 'object' &&
      'error' in stripeCustomerCheck
    ) {
      throw new Error(stripeCustomerCheck.error!);
    }

    try {
      const customer = await this.stripe!.customers.create({
        email,
        name,
      });

      return customer;
    } catch (error) {
      logError('Error creating customer:', error);
      throw error;
    }
  }

  /**
   * Update a customer's payment method
   * @param customerId - The Stripe customer ID
   * @param paymentMethodId - The Stripe payment method ID
   * @returns The updated customer
   */
  async updatePaymentMethod(
    customerId: string,
    paymentMethodId: string
  ): Promise<any> {
    const stripePaymentCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'updatePaymentMethod' }
    );
    if (
      typeof stripePaymentCheck === 'object' &&
      'error' in stripePaymentCheck
    ) {
      throw new Error(stripePaymentCheck.error!);
    }

    try {
      // Attach the payment method to the customer
      await this.stripe!.paymentMethods.attach(paymentMethodId, {
        customer: customerId,
      });

      // Set it as the default payment method
      const customer = await this.stripe!.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      });

      return customer;
    } catch (error) {
      logError('Error updating payment method:', error);
      throw error;
    }
  }

  /**
   * List a customer's invoices
   * @param customerId - The Stripe customer ID
   * @returns List of invoices
   */
  async listInvoices(customerId: string): Promise<any[]> {
    const stripeInvoicesCheck = ErrorMigrationHelpers.requireService(
      this.stripe,
      'Stripe',
      { service: 'PaymentService', operation: 'listInvoices' }
    );
    if (
      typeof stripeInvoicesCheck === 'object' &&
      'error' in stripeInvoicesCheck
    ) {
      throw new Error(stripeInvoicesCheck.error!);
    }

    try {
      const invoices = await this.stripe!.invoices.list({
        customer: customerId,
        limit: 10,
      });

      return invoices.data;
    } catch (error) {
      logError('Error listing invoices:', error);
      throw error;
    }
  }

  /**
   * Shutdown the payment service
   */
  async shutdown(): Promise<void> {
    try {
      // Save any pending subscription data
      if (this._initialized) {
        const subscriptionData = await this.loadSubscriptionData();
        await this.saveSubscriptionData(subscriptionData);
      }

      // Clear instance variables
      this.stripe = null;
      this.stripePublicKey = null;
      this.stripeSecretKey = null;
      this.productId = null;
      this.priceId = null;
      this.planDetails = null;
      this._initialized = false;

      logger.info('Payment service shut down', {});
    } catch (error) {
      logError('Error shutting down payment service', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
