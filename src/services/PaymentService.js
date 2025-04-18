import Stripe from 'stripe';
import { logger } from '../utils/logger.js';
import path from 'path';
import fs from 'fs';
import { app, shell } from 'electron';
import { join } from 'path';

/**
 * Service for handling payments and subscriptions via Stripe
 */
export default class PaymentService {
  /**
   * Initialize the payment service
   * @param {Object} settingsService - The settings service instance
   */
  constructor(settingsService) {
    this.settingsService = settingsService;
    this._initialized = false;
    this.stripe = null;
    this.stripePublicKey = null;
    this.stripeSecretKey = null;
    this.productId = null;
    this.priceId = null;
    this.planDetails = null;
    
    // Path for storing subscription data
    this.subscriptionDataPath = path.join(app.getPath('userData'), 'subscription.json');
  }

  /**
   * Initialize the payment service with Stripe credentials
   */
  async initialize() {
    if (this._initialized) {
      return;
    }

    try {
      const settings = await this.settingsService.getSettings();
      if (!settings.stripeSecretKey) {
        logger.warn('Stripe API key not configured. Payment service will not be fully functional.');
        this._initialized = false;
        return;
      }

      this.stripe = new Stripe(settings.stripeSecretKey, {
        apiVersion: '2023-10-16'
      });

      this._initialized = true;
      logger.info('Payment service initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize payment service:', error);
      throw error;
    }
  }

  /**
   * Get the current subscription status
   * @returns {Object} Subscription status and details
   */
  async getSubscriptionStatus() {
    try {
      // Load subscription data from file
      const subscriptionData = await this.loadSubscriptionData();
      
      // If we have a customer ID and Stripe is initialized, check subscription on Stripe
      if (subscriptionData.customerId && this.stripe) {
        try {
          const customer = await this.stripe.customers.retrieve(subscriptionData.customerId, {
            expand: ['subscriptions']
          });
          
          if (customer.deleted) {
            return {
              active: false,
              plan: 'free',
              message: 'Customer account deleted'
            };
          }
          
          // Check if customer has an active subscription
          const subscriptions = customer.subscriptions.data;
          if (subscriptions && subscriptions.length > 0) {
            const latestSubscription = subscriptions[0];
            
            return {
              active: latestSubscription.status === 'active',
              plan: 'premium',
              subscriptionId: latestSubscription.id,
              currentPeriodEnd: new Date(latestSubscription.current_period_end * 1000),
              cancelAtPeriodEnd: latestSubscription.cancel_at_period_end,
              customerId: customer.id,
              priceId: latestSubscription.items.data[0].price.id
            };
          }
        } catch (stripeError) {
          console.error('Error fetching subscription from Stripe:', stripeError);
        }
      }
      
      // Return local subscription data if can't check with Stripe
      return {
        active: subscriptionData.active || false,
        plan: subscriptionData.active ? 'premium' : 'free',
        currentPeriodEnd: subscriptionData.currentPeriodEnd || null,
        message: this.stripe ? 'No active subscription found' : 'Running in offline mode'
      };
    } catch (error) {
      console.error('Error getting subscription status:', error);
      return {
        active: false,
        plan: 'free',
        error: error.message
      };
    }
  }

  /**
   * Create a checkout session and redirect to Stripe checkout
   * @returns {string} The URL to redirect to for checkout
   */
  async createCheckoutSession() {
    if (!this.stripe) {
      throw new Error('Stripe is not initialized');
    }
    
    try {
      // Load existing subscription data
      const subscriptionData = await this.loadSubscriptionData();
      
      // Set success and cancel URLs
      const successUrl = 'personalflow://payment/success';
      const cancelUrl = 'personalflow://payment/cancel';
      
      // Create the session
      const session = await this.stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        customer: subscriptionData.customerId || undefined,
        line_items: [
          {
            price: this.priceId,
            quantity: 1,
          },
        ],
        mode: 'subscription',
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      
      return session.url;
    } catch (error) {
      console.error('Error creating checkout session:', error);
      throw error;
    }
  }

  /**
   * Open the customer portal for managing subscription
   * @returns {string} The URL to the customer portal
   */
  async openCustomerPortal() {
    if (!this.stripe) {
      throw new Error('Stripe is not initialized');
    }
    
    try {
      const subscriptionData = await this.loadSubscriptionData();
      
      if (!subscriptionData.customerId) {
        throw new Error('No customer ID found');
      }
      
      // Create a portal session
      const returnUrl = 'personalflow://settings';
      const session = await this.stripe.billingPortal.sessions.create({
        customer: subscriptionData.customerId,
        return_url: returnUrl,
      });
      
      // Open the portal URL in the default browser
      shell.openExternal(session.url);
      
      return session.url;
    } catch (error) {
      console.error('Error opening customer portal:', error);
      throw error;
    }
  }

  /**
   * Handle successful payment and subscription activation
   * @param {string} sessionId - The Stripe checkout session ID
   */
  async handleSubscriptionSuccess(sessionId) {
    if (!this.stripe) {
      throw new Error('Stripe is not initialized');
    }
    
    try {
      // Retrieve the session from Stripe
      const session = await this.stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription', 'customer']
      });
      
      if (!session) {
        throw new Error('Invalid session ID');
      }
      
      // Update local subscription data
      const subscriptionData = {
        active: true,
        customerId: session.customer.id,
        subscriptionId: session.subscription.id,
        currentPeriodEnd: new Date(session.subscription.current_period_end * 1000),
        cancelAtPeriodEnd: session.subscription.cancel_at_period_end,
        lastUpdated: new Date()
      };
      
      // Save subscription data
      await this.saveSubscriptionData(subscriptionData);
      
      return subscriptionData;
    } catch (error) {
      console.error('Error handling subscription success:', error);
      throw error;
    }
  }

  /**
   * Check if a feature is available based on subscription status
   * @param {string} featureName - The name of the feature to check
   * @returns {Promise<boolean>} Whether the feature is available
   */
  async isFeatureAvailable(featureName) {
    try {
      const subscriptionStatus = await this.getSubscriptionStatus();
      
      // Define feature availability for different plans
      const freeFeatures = [
        'basic_contacts',
        'local_storage',
        'basic_reminders'
      ];
      
      const premiumFeatures = [
        ...freeFeatures,
        'unlimited_contacts',
        'cloud_sync',
        'linkedin_enrichment',
        'ai_insights',
        'reporting',
        'priority_support'
      ];
      
      // Check if feature is available for current plan
      if (subscriptionStatus.active) {
        return premiumFeatures.includes(featureName);
      } else {
        return freeFeatures.includes(featureName);
      }
    } catch (error) {
      console.error(`Error checking feature availability for ${featureName}:`, error);
      
      // Default to available in development mode for easier testing
      if (process.argv.includes('--dev')) {
        return true;
      }
      
      return false;
    }
  }

  /**
   * Get details of available subscription plans
   * @returns {Object} Plan details
   */
  async getPlans() {
    try {
      // If Stripe is initialized and we have a product ID, fetch plans from Stripe
      if (this.stripe && this.productId) {
        const product = await this.stripe.products.retrieve(this.productId, {
          expand: ['default_price']
        });
        
        if (product) {
          const price = product.default_price;
          
          return {
            free: {
              name: 'Free',
              price: 0,
              features: [
                'Basic contact management',
                'Local storage only',
                'Limited to 100 contacts'
              ]
            },
            premium: {
              name: product.name,
              price: price.unit_amount / 100,
              interval: price.recurring.interval,
              currency: price.currency,
              features: product.metadata.features ? 
                product.metadata.features.split(',').map(f => f.trim()) : 
                this.planDetails.features
            }
          };
        }
      }
      
      // Return default plans if unable to fetch from Stripe
      return {
        free: {
          name: 'Free',
          price: 0,
          features: [
            'Basic contact management',
            'Local storage only',
            'Limited to 100 contacts'
          ]
        },
        premium: {
          name: this.planDetails.name,
          price: this.planDetails.priceMonthly,
          interval: 'month',
          currency: 'usd',
          features: this.planDetails.features
        }
      };
    } catch (error) {
      console.error('Error getting subscription plans:', error);
      
      // Return default plans on error
      return {
        free: {
          name: 'Free',
          price: 0,
          features: [
            'Basic contact management',
            'Local storage only',
            'Limited to 100 contacts'
          ]
        },
        premium: {
          name: this.planDetails.name,
          price: this.planDetails.priceMonthly,
          interval: 'month',
          currency: 'usd',
          features: this.planDetails.features
        }
      };
    }
  }

  /**
   * Load subscription data from storage
   * @returns {Object} The subscription data
   */
  async loadSubscriptionData() {
    try {
      if (fs.existsSync(this.subscriptionDataPath)) {
        const data = fs.readFileSync(this.subscriptionDataPath, 'utf8');
        return JSON.parse(data);
      }
      return {};
    } catch (error) {
      console.error('Error loading subscription data:', error);
      return {};
    }
  }

  /**
   * Save subscription data to storage
   * @param {Object} data - The subscription data to save
   */
  async saveSubscriptionData(data) {
    try {
      // Ensure the directory exists
      const dir = path.dirname(this.subscriptionDataPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      
      fs.writeFileSync(this.subscriptionDataPath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
      console.error('Error saving subscription data:', error);
      throw error;
    }
  }

  async createSubscription(customerId, priceId) {
    if (!this._initialized) {
      throw new Error('Payment service not initialized');
    }

    try {
      // Create the subscription
      const subscription = await this.stripe.subscriptions.create({
        customer: customerId,
        items: [{ price: priceId }],
        payment_behavior: 'default_incomplete',
        expand: ['latest_invoice.payment_intent']
      });

      return {
        subscriptionId: subscription.id,
        clientSecret: subscription.latest_invoice.payment_intent.client_secret
      };
    } catch (error) {
      logger.error('Error creating subscription:', error);
      throw error;
    }
  }

  async cancelSubscription(subscriptionId) {
    if (!this._initialized) {
      throw new Error('Payment service not initialized');
    }

    try {
      const canceledSubscription = await this.stripe.subscriptions.del(subscriptionId);
      return {
        success: true,
        status: canceledSubscription.status,
        canceledAt: canceledSubscription.canceled_at
      };
    } catch (error) {
      logger.error('Error canceling subscription:', error);
      throw error;
    }
  }

  async createCustomer(email, name) {
    if (!this._initialized) {
      throw new Error('Payment service not initialized');
    }

    try {
      const customer = await this.stripe.customers.create({
        email,
        name
      });

      return {
        customerId: customer.id,
        email: customer.email,
        name: customer.name
      };
    } catch (error) {
      logger.error('Error creating customer:', error);
      throw error;
    }
  }

  async updatePaymentMethod(customerId, paymentMethodId) {
    if (!this._initialized) {
      throw new Error('Payment service not initialized');
    }

    try {
      await this.stripe.paymentMethods.attach(paymentMethodId, {
        customer: customerId
      });

      await this.stripe.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId
        }
      });

      return { success: true };
    } catch (error) {
      logger.error('Error updating payment method:', error);
      throw error;
    }
  }

  async listInvoices(customerId) {
    if (!this._initialized) {
      throw new Error('Payment service not initialized');
    }

    try {
      const invoices = await this.stripe.invoices.list({
        customer: customerId,
        limit: 10,
        status: 'paid'
      });

      return invoices.data.map(invoice => ({
        id: invoice.id,
        amount: invoice.amount_paid,
        currency: invoice.currency,
        status: invoice.status,
        created: invoice.created,
        pdfUrl: invoice.invoice_pdf
      }));
    } catch (error) {
      logger.error('Error listing invoices:', error);
      throw error;
    }
  }
} 