import { AttributeSelectionType, RecommendationSourceType, RecommendationMultipleMode, SubscriptionPlan, SubscriptionStatus, EmployeeInviteStatus, CatProduct, IngredientUnit, IngredientStockEntrySource, OrderSourceType, PosShiftStatus, CustomerPaymentProvider, DineInPaymentTiming, DiningTableShape, DiningTableStatus, TableServiceRequestType, TableServiceRequestStatus, CustomPlanRequestStatus, ExpenseType, DeliveryStatus } from '@prisma/client';
import { faker } from '@faker-js/faker';
import Decimal from 'decimal.js';



export function fakeUser() {
  return {
    name: faker.person.fullName(),
    username: faker.internet.userName(),
    email: undefined,
    emailVerified: undefined,
    image: undefined,
    password: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeUserComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    username: faker.internet.userName(),
    email: undefined,
    emailVerified: undefined,
    image: undefined,
    password: undefined,
    roleId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRole() {
  return {
    name: faker.person.fullName(),
    slug: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRoleComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    slug: undefined,
    restaurantId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePermission() {
  return {
    name: faker.person.fullName(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePermissionComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    roleId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurant() {
  return {
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    subdomain: faker.lorem.words(5),
    logoUrl: undefined,
    logoKey: undefined,
    mainBannerUrl: undefined,
    themePrimaryColor: undefined,
    paymentTerminalIp: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    subdomain: faker.lorem.words(5),
    logoUrl: undefined,
    logoKey: undefined,
    mainBannerUrl: undefined,
    themePrimaryColor: undefined,
    menuBannerUrls: [],
    posServiceChargeEnabled: false,
    posServiceChargeAmount: 0,
    kioskServiceChargeEnabled: false,
    kioskServiceChargeAmount: 0,
    onlineServiceChargeEnabled: false,
    onlineServiceChargeAmount: 0,
    deliveryEnabled: true,
    codEnabled: false,
    riderPayPerKm: 0,
    dineInEnabled: true,
    cardPaymentsEnabled: true,
    websiteEnabled: true,
    kioskEnabled: true,
    kdsEnabled: true,
    orderDisplayEnabled: true,
    onscreenKeyboardEnabled: true,
    dineInPaymentTiming: DineInPaymentTiming.ON_LEAVE,
    currencyCode: 'EUR',
    countryCode: 'ES',
    paymentTerminalIp: undefined,
    ownerId: faker.string.uuid(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
    customerPaymentProvider: CustomerPaymentProvider.NONE,
    paypalPaymentsEnabled: false,
    stripePaymentsEnabled: false,
    walletPaymentsEnabled: false,
    bizumPaymentsEnabled: false,
  };
}
export function fakeMenuQrVisit() {
  return {
    branchId: undefined,
    visitorId: faker.lorem.words(5),
    visitDay: faker.lorem.words(5),
    userAgent: undefined,
  };
}
export function fakeMenuQrVisitComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    visitorId: faker.lorem.words(5),
    visitDay: faker.lorem.words(5),
    visitedAt: new Date(),
    userAgent: undefined,
  };
}
export function fakeRestaurantPayPalCredentials() {
  return {
    clientId: faker.lorem.words(5),
    clientSecretEnc: faker.lorem.words(5),
    webhookId: undefined,
    lastVerifiedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantPayPalCredentialsComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    clientId: faker.lorem.words(5),
    clientSecretEnc: faker.lorem.words(5),
    webhookId: undefined,
    mode: 'sandbox',
    currency: 'EUR',
    countryCode: 'ES',
    isVerified: false,
    lastVerifiedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantStripeCredentials() {
  return {
    publishableKey: faker.lorem.words(5),
    secretKeyEnc: faker.lorem.words(5),
    webhookSecretEnc: undefined,
    lastVerifiedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantStripeCredentialsComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    publishableKey: faker.lorem.words(5),
    secretKeyEnc: faker.lorem.words(5),
    webhookSecretEnc: undefined,
    mode: 'test',
    isVerified: false,
    lastVerifiedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantJazzCashCredentials() {
  return {
    merchantId: faker.lorem.words(5),
    passwordEnc: faker.lorem.words(5),
    integritySaltEnc: faker.lorem.words(5),
    returnUrl: undefined,
    lastVerifiedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantJazzCashCredentialsComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    merchantId: faker.lorem.words(5),
    passwordEnc: faker.lorem.words(5),
    integritySaltEnc: faker.lorem.words(5),
    returnUrl: undefined,
    mode: 'sandbox',
    isVerified: false,
    lastVerifiedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantEasypaisaCredentials() {
  return {
    storeId: faker.lorem.words(5),
    hashKeyEnc: faker.lorem.words(5),
    username: undefined,
    passwordEnc: undefined,
    lastVerifiedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantEasypaisaCredentialsComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    storeId: faker.lorem.words(5),
    hashKeyEnc: faker.lorem.words(5),
    username: undefined,
    passwordEnc: undefined,
    mode: 'sandbox',
    isVerified: false,
    lastVerifiedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantBizumCredentials() {
  return {
    merchantCode: faker.lorem.words(5),
    terminal: faker.lorem.words(5),
    secretKeyEnc: faker.lorem.words(5),
    lastVerifiedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantBizumCredentialsComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    merchantCode: faker.lorem.words(5),
    terminal: faker.lorem.words(5),
    secretKeyEnc: faker.lorem.words(5),
    mode: 'test',
    isVerified: false,
    lastVerifiedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantPayPalIntegration() {
  return {
    trackingId: faker.lorem.words(5),
    paypalMerchantId: undefined,
    accountStatus: undefined,
    primaryEmail: undefined,
    countryCode: undefined,
    currencyCode: undefined,
    onboardedAt: undefined,
    lastStatusCheckAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantPayPalIntegrationComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    trackingId: faker.lorem.words(5),
    paypalMerchantId: undefined,
    permissionsGranted: false,
    accountStatus: undefined,
    paymentsReceivable: false,
    primaryEmail: undefined,
    countryCode: undefined,
    currencyCode: undefined,
    onboardedAt: undefined,
    lastStatusCheckAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDiningTable() {
  return {
    name: faker.person.fullName(),
    guestEmail: undefined,
    guestAccountId: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDiningTableComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    name: faker.person.fullName(),
    sortOrder: 0,
    shape: DiningTableShape.SQUARE,
    status: DiningTableStatus.AVAILABLE,
    guestEmail: undefined,
    guestAccountId: undefined,
    gridRow: 0,
    gridCol: 0,
    gridRowSpan: 1,
    gridColSpan: 1,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeTableServiceRequest() {
  return {
    branchId: undefined,
    type: faker.helpers.arrayElement([TableServiceRequestType.SERVICE, TableServiceRequestType.BILL] as const),
    message: undefined,
    updatedAt: faker.date.anytime(),
    resolvedAt: undefined,
    resolvedByUserId: undefined,
  };
}
export function fakeTableServiceRequestComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    diningTableId: faker.string.uuid(),
    type: faker.helpers.arrayElement([TableServiceRequestType.SERVICE, TableServiceRequestType.BILL] as const),
    status: TableServiceRequestStatus.OPEN,
    message: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
    resolvedAt: undefined,
    resolvedByUserId: undefined,
  };
}
export function fakeBranch() {
  return {
    name: faker.person.fullName(),
    address: undefined,
    phone: undefined,
    latitude: undefined,
    longitude: undefined,
    deliveryRadiusKm: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeBranchComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    name: faker.person.fullName(),
    address: undefined,
    phone: undefined,
    latitude: undefined,
    longitude: undefined,
    deliveryRadiusKm: undefined,
    openingHours: [],
    timeZone: '',
    slotDurationMinutes: 30,
    tableFloorRows: 4,
    tableFloorCols: 4,
    isActive: true,
    planQuotaLocked: false,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePosShift() {
  return {
    endedAt: undefined,
    closingCashInLocker: undefined,
    notes: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakePosShiftComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    openedByUserId: faker.string.uuid(),
    closedByUserId: undefined,
    startedAt: new Date(),
    endedAt: undefined,
    closingCashInLocker: undefined,
    status: PosShiftStatus.OPEN,
    notes: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantSubscription() {
  return {
    trialEndsAt: undefined,
    currentPeriodEnd: undefined,
    notes: undefined,
    agreedPrice: undefined,
    paypalSubscriptionId: undefined,
    paypalPlanId: undefined,
    adminPeriodEndAt: undefined,
    registrationFeePaidAt: undefined,
    registrationFeeAmount: undefined,
    billingInterval: undefined,
    cancelRequestedAt: undefined,
    refundRequestedAt: undefined,
    refundedAt: undefined,
    refundAmount: undefined,
    refundCurrency: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantSubscriptionComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    plan: SubscriptionPlan.FREE,
    status: SubscriptionStatus.TRIAL,
    trialEndsAt: undefined,
    currentPeriodEnd: undefined,
    notes: undefined,
    agreedPrice: undefined,
    customSelectedModules: [],
    paypalSubscriptionId: undefined,
    paypalPlanId: undefined,
    autoRenew: true,
    adminPeriodEndAt: undefined,
    registrationFeePaid: false,
    registrationFeePaidAt: undefined,
    registrationFeeAmount: undefined,
    registrationFeeCurrency: 'EUR',
    billingInterval: undefined,
    cancelRequestedAt: undefined,
    refundRequestedAt: undefined,
    refundedAt: undefined,
    refundAmount: undefined,
    refundCurrency: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeSubscriptionCatalog() {
  return {
    plan: faker.helpers.arrayElement([SubscriptionPlan.FREE, SubscriptionPlan.ESSENTIAL, SubscriptionPlan.BASIC, SubscriptionPlan.GROWTH, SubscriptionPlan.SCALE, SubscriptionPlan.PRO, SubscriptionPlan.CUSTOM] as const),
    name: faker.person.fullName(),
    price: faker.number.int(),
    priceLabel: faker.lorem.words(5),
    description: faker.lorem.words(5),
    paypalProductId: undefined,
    paypalPlanId: undefined,
    paypalYearlyPlanId: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeSubscriptionCatalogComplete() {
  return {
    id: faker.string.uuid(),
    plan: faker.helpers.arrayElement([SubscriptionPlan.FREE, SubscriptionPlan.ESSENTIAL, SubscriptionPlan.BASIC, SubscriptionPlan.GROWTH, SubscriptionPlan.SCALE, SubscriptionPlan.PRO, SubscriptionPlan.CUSTOM] as const),
    name: faker.person.fullName(),
    price: faker.number.int(),
    priceLabel: faker.lorem.words(5),
    description: faker.lorem.words(5),
    features: [],
    monthlyDiscountEnabled: false,
    monthlyDiscountPercent: 0,
    yearlyPrice: 0,
    yearlyDiscountEnabled: false,
    yearlyDiscountPercent: 0,
    paypalProductId: undefined,
    paypalPlanId: undefined,
    paypalYearlyPlanId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeSubscriptionPayment() {
  return {
    amount: faker.number.float(),
    periodStart: undefined,
    periodEnd: undefined,
    notes: undefined,
    paypalTransactionId: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeSubscriptionPaymentComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    restaurantSubscriptionId: undefined,
    amount: faker.number.float(),
    currency: 'EUR',
    paidAt: new Date(),
    periodStart: undefined,
    periodEnd: undefined,
    notes: undefined,
    paypalTransactionId: undefined,
    recordedByUserId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePlatformSetting() {
  return {
    key: faker.lorem.words(5),
    value: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePlatformSettingComplete() {
  return {
    id: faker.string.uuid(),
    key: faker.lorem.words(5),
    value: faker.lorem.words(5),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDemoRequest() {
  return {
    name: faker.person.fullName(),
    email: faker.internet.email(),
    restaurantName: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDemoRequestComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    email: faker.internet.email(),
    restaurantName: faker.lorem.words(5),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomPlanRequest() {
  return {
    name: faker.person.fullName(),
    email: faker.internet.email(),
    restaurantName: faker.lorem.words(5),
    reviewedAt: undefined,
    reviewedByUserId: undefined,
    notes: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomPlanRequestComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    email: faker.internet.email(),
    restaurantName: faker.lorem.words(5),
    restaurantId: undefined,
    selectedModules: [],
    status: CustomPlanRequestStatus.PENDING,
    reviewedAt: undefined,
    reviewedByUserId: undefined,
    notes: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeNewsletterSubscriber() {
  return {
    email: faker.internet.email(),
    name: undefined,
    unsubscribedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeNewsletterSubscriberComplete() {
  return {
    id: faker.string.uuid(),
    email: faker.internet.email(),
    name: undefined,
    source: 'footer',
    unsubscribedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeNewsletterCampaign() {
  return {
    subject: faker.lorem.words(5),
    htmlBody: faker.lorem.words(5),
    textBody: undefined,
    buttonTitle: undefined,
    buttonLink: undefined,
    sentByEmail: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeNewsletterCampaignComplete() {
  return {
    id: faker.string.uuid(),
    subject: faker.lorem.words(5),
    htmlBody: faker.lorem.words(5),
    textBody: undefined,
    buttonTitle: undefined,
    buttonLink: undefined,
    status: 'SENT',
    recipientCount: 0,
    successCount: 0,
    failureCount: 0,
    sentByEmail: undefined,
    sentAt: new Date(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeBlogPost() {
  return {
    title: faker.lorem.words(5),
    slug: faker.lorem.words(5),
    imageUrl: undefined,
    shortDescription: faker.lorem.words(5),
    contentHtml: faker.lorem.words(5),
    seoTitle: undefined,
    seoDescription: undefined,
    seoImageUrl: undefined,
    publishedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeBlogPostComplete() {
  return {
    id: faker.string.uuid(),
    title: faker.lorem.words(5),
    slug: faker.lorem.words(5),
    imageUrl: undefined,
    shortDescription: faker.lorem.words(5),
    contentHtml: faker.lorem.words(5),
    seoTitle: undefined,
    seoDescription: undefined,
    seoImageUrl: undefined,
    featured: false,
    english: true,
    spanish: false,
    status: 'DRAFT',
    publishedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePlatformFaq() {
  return {
    question: faker.lorem.words(5),
    answer: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePlatformFaqComplete() {
  return {
    id: faker.string.uuid(),
    question: faker.lorem.words(5),
    answer: faker.lorem.words(5),
    sortOrder: 0,
    status: 'PUBLISHED',
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationHeading() {
  return {
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationHeadingComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    sortOrder: 0,
    status: 'PUBLISHED',
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationSubHeading() {
  return {
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationSubHeadingComplete() {
  return {
    id: faker.string.uuid(),
    headingId: faker.string.uuid(),
    name: faker.person.fullName(),
    slug: faker.lorem.words(5),
    sortOrder: 0,
    status: 'PUBLISHED',
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationModule() {
  return {
    name: faker.person.fullName(),
    nameEs: undefined,
    shortDescription: faker.lorem.words(5),
    shortDescriptionEs: undefined,
    contentHtml: faker.lorem.words(5),
    contentHtmlEs: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDocumentationModuleComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    nameEs: undefined,
    shortDescription: faker.lorem.words(5),
    shortDescriptionEs: undefined,
    contentHtml: faker.lorem.words(5),
    contentHtmlEs: undefined,
    sortOrder: 0,
    status: 'PUBLISHED',
    headingId: undefined,
    subHeadingId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeEmployee() {
  return {
    updatedAt: faker.date.anytime(),
  };
}
export function fakeEmployeeComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    userId: faker.string.uuid(),
    roleId: faker.string.uuid(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeEmployeeBranchComplete() {
  return {
    employeeId: faker.string.uuid(),
    branchId: faker.string.uuid(),
  };
}
export function fakeEmployeeInvite() {
  return {
    email: faker.internet.email(),
    token: faker.lorem.words(5),
    expiresAt: faker.date.anytime(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeEmployeeInviteComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    email: faker.internet.email(),
    roleId: faker.string.uuid(),
    branchIds: [],
    token: faker.lorem.words(5),
    status: EmployeeInviteStatus.PENDING,
    invitedById: faker.string.uuid(),
    expiresAt: faker.date.anytime(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuCategory() {
  return {
    name: faker.person.fullName(),
    imageUrl: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuCategoryComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    imageUrl: undefined,
    restaurantId: faker.string.uuid(),
    sortOrder: 0,
    showInFront: true,
    planQuotaLocked: false,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuCategoryHiddenBranchComplete() {
  return {
    categoryId: faker.string.uuid(),
    branchId: faker.string.uuid(),
  };
}
export function fakeMenuItemCategoryComplete() {
  return {
    menuItemId: faker.string.uuid(),
    categoryId: faker.string.uuid(),
    sortOrder: 0,
    createdAt: new Date(),
  };
}
export function fakeMenuItem() {
  return {
    name: faker.person.fullName(),
    description: undefined,
    imageUrl: undefined,
    imageKey: undefined,
    price: faker.number.float(),
    salePrice: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    description: undefined,
    imageUrl: undefined,
    imageKey: undefined,
    price: faker.number.float(),
    salePrice: undefined,
    categoryId: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    isActive: true,
    planQuotaLocked: false,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemPersonalizeGroup() {
  return {
    parentName: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemPersonalizeGroupComplete() {
  return {
    id: faker.string.uuid(),
    menuItemId: faker.string.uuid(),
    parentName: faker.lorem.words(5),
    maxItems: 2,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemPersonalizeOption() {
  return {
    name: faker.person.fullName(),
    imageUrl: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemPersonalizeOptionComplete() {
  return {
    id: faker.string.uuid(),
    groupId: faker.string.uuid(),
    name: faker.person.fullName(),
    imageUrl: undefined,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantVariation() {
  return {
    name: faker.person.fullName(),
    shortLabel: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRestaurantVariationComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    name: faker.person.fullName(),
    shortLabel: undefined,
    sortOrder: 0,
    isActive: true,
    planQuotaLocked: false,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemVariation() {
  return {
    name: faker.person.fullName(),
    title: faker.lorem.words(5),
    imageUrl: undefined,
    imageKey: undefined,
    swatchHex: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemVariationComplete() {
  return {
    id: faker.string.uuid(),
    menuItemId: faker.string.uuid(),
    name: faker.person.fullName(),
    title: faker.lorem.words(5),
    imageUrl: undefined,
    imageKey: undefined,
    swatchHex: undefined,
    sortOrder: 0,
    priceDelta: 0,
    restaurantVariationId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemOffer() {
  return {
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemOfferComplete() {
  return {
    id: faker.string.uuid(),
    baseItemId: faker.string.uuid(),
    offeredItemId: faker.string.uuid(),
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemDeal() {
  return {
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemDealComplete() {
  return {
    id: faker.string.uuid(),
    baseItemId: faker.string.uuid(),
    dealItemId: faker.string.uuid(),
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemAttributeGroup() {
  return {
    name: faker.person.fullName(),
    multipleMode: undefined,
    freeQuantity: undefined,
    minItems: undefined,
    maxItems: undefined,
    categoryDiscountPercent: undefined,
    categoryExtraCostPercent: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemAttributeGroupComplete() {
  return {
    id: faker.string.uuid(),
    menuItemId: faker.string.uuid(),
    name: faker.person.fullName(),
    sortOrder: 0,
    selectionType: AttributeSelectionType.SINGLE,
    required: false,
    sourceType: RecommendationSourceType.CATEGORY,
    multipleMode: undefined,
    freeQuantity: undefined,
    minItems: undefined,
    maxItems: undefined,
    linkedCategoryId: undefined,
    linkedProductId: undefined,
    defaultLinkedMenuItemId: undefined,
    defaultLinkedRestaurantVariationId: undefined,
    includeDefaultLinkedVariationPrice: true,
    categoryDiscountPercent: undefined,
    categoryExtraCostPercent: undefined,
    productOverrides: {},
    productCategoryIds: [],
    useVariationPricing: false,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemAttributeGroupVariationLimit() {
  return {
    minItems: faker.number.int(),
    maxItems: faker.number.int(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemAttributeGroupVariationLimitComplete() {
  return {
    id: faker.string.uuid(),
    groupId: faker.string.uuid(),
    variationId: faker.string.uuid(),
    minItems: faker.number.int(),
    maxItems: faker.number.int(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomerAccount() {
  return {
    email: faker.internet.email(),
    emailNormalized: faker.lorem.words(5),
    passwordHash: faker.lorem.words(5),
    name: faker.person.fullName(),
    phone: undefined,
    emailVerifiedAt: undefined,
    disabledAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomerAccountComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    email: faker.internet.email(),
    emailNormalized: faker.lorem.words(5),
    passwordHash: faker.lorem.words(5),
    name: faker.person.fullName(),
    phone: undefined,
    emailVerifiedAt: undefined,
    disabledAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomerSession() {
  return {
    tokenHash: faker.lorem.words(5),
    expiresAt: faker.date.anytime(),
    userAgent: undefined,
    ipAddress: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomerSessionComplete() {
  return {
    id: faker.string.uuid(),
    accountId: faker.string.uuid(),
    tokenHash: faker.lorem.words(5),
    expiresAt: faker.date.anytime(),
    userAgent: undefined,
    ipAddress: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomer() {
  return {
    name: faker.person.fullName(),
    email: undefined,
    phone: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeCustomerComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    email: undefined,
    phone: faker.lorem.words(5),
    restaurantId: faker.string.uuid(),
    accountId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrder() {
  return {
    idempotencyKey: undefined,
    ticketNumber: undefined,
    ticketDate: undefined,
    status: faker.lorem.words(5),
    total: faker.number.float(),
    address: undefined,
    customerComment: undefined,
    tableLabel: undefined,
    servedAt: undefined,
    orderScheduleSlot: undefined,
    orderScheduleAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrderComplete() {
  return {
    id: faker.string.uuid(),
    shortOrderId: '[object Object]',
    idempotencyKey: undefined,
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    customerId: undefined,
    customerAccountId: undefined,
    ticketNumber: undefined,
    ticketDate: undefined,
    status: faker.lorem.words(5),
    total: faker.number.float(),
    sourceType: OrderSourceType.OTHER,
    address: undefined,
    taxAmount: 0,
    discountAmount: 0,
    serviceChargeAmount: 0,
    cutleryRequested: false,
    customerComment: undefined,
    diningTableId: undefined,
    tableLabel: undefined,
    servedAt: undefined,
    posShiftId: undefined,
    orderScheduleMode: 'asap',
    orderScheduleSlot: undefined,
    orderScheduleAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrderItem() {
  return {
    productName: undefined,
    quantity: faker.number.int(),
    price: faker.number.float(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrderItemComplete() {
  return {
    id: faker.string.uuid(),
    orderId: faker.string.uuid(),
    menuItemId: undefined,
    productName: undefined,
    quantity: faker.number.int(),
    price: faker.number.float(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrderItemModifier() {
  return {
    name: faker.person.fullName(),
    groupName: undefined,
    unitPrice: faker.number.float(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOrderItemModifierComplete() {
  return {
    id: faker.string.uuid(),
    orderItemId: faker.string.uuid(),
    menuItemId: undefined,
    name: faker.person.fullName(),
    groupName: undefined,
    unitPrice: faker.number.float(),
    quantity: 1,
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePayment() {
  return {
    amount: faker.number.float(),
    status: faker.lorem.words(5),
    method: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakePaymentComplete() {
  return {
    id: faker.string.uuid(),
    orderId: faker.string.uuid(),
    amount: faker.number.float(),
    status: faker.lorem.words(5),
    method: faker.lorem.words(5),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
    restaurantId: undefined,
  };
}
export function fakeIngredient() {
  return {
    name: faker.person.fullName(),
    description: undefined,
    imageUrl: undefined,
    sku: undefined,
    minQuantity: undefined,
    unitCost: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeIngredientComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    name: faker.person.fullName(),
    description: undefined,
    quantity: 0,
    unit: IngredientUnit.PCS,
    isMajor: false,
    imageUrl: undefined,
    sku: undefined,
    minQuantity: undefined,
    unitCost: undefined,
    isActive: true,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemIngredient() {
  return {
    quantity: faker.number.float(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeMenuItemIngredientComplete() {
  return {
    id: faker.string.uuid(),
    menuItemId: faker.string.uuid(),
    menuItemVariationId: undefined,
    ingredientId: faker.string.uuid(),
    quantity: faker.number.float(),
    sortOrder: 0,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeIngredientStockEntry() {
  return {
    quantity: faker.number.float(),
    reason: faker.lorem.words(5),
  };
}
export function fakeIngredientStockEntryComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    ingredientId: faker.string.uuid(),
    menuItemId: undefined,
    menuItemVariationId: undefined,
    quantity: faker.number.float(),
    reason: faker.lorem.words(5),
    source: IngredientStockEntrySource.MANUAL,
    orderId: undefined,
    createdByUserId: undefined,
    createdAt: new Date(),
  };
}
export function fakeBranchIngredientStock() {
  return {
    minQuantity: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeBranchIngredientStockComplete() {
  return {
    id: faker.string.uuid(),
    branchId: faker.string.uuid(),
    ingredientId: faker.string.uuid(),
    quantity: 0,
    minQuantity: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeProductStock() {
  return {
    name: faker.person.fullName(),
    imageProduct: undefined,
    price: faker.number.float(),
    stock: faker.number.float(),
    cat: faker.helpers.arrayElement([CatProduct.ELECTRO, CatProduct.DRINK, CatProduct.FOOD, CatProduct.FASHION] as const),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeProductStockComplete() {
  return {
    id: faker.string.uuid(),
    name: faker.person.fullName(),
    imageProduct: undefined,
    price: faker.number.float(),
    stock: faker.number.float(),
    cat: faker.helpers.arrayElement([CatProduct.ELECTRO, CatProduct.DRINK, CatProduct.FOOD, CatProduct.FASHION] as const),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeProduct() {
  return {
    sellprice: faker.number.float(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeProductComplete() {
  return {
    id: faker.string.uuid(),
    productId: faker.string.uuid(),
    sellprice: faker.number.float(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOnSaleProduct() {
  return {
    quantity: faker.number.int(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeOnSaleProductComplete() {
  return {
    id: faker.string.uuid(),
    productId: faker.string.uuid(),
    quantity: faker.number.int(),
    saledate: new Date(),
    transactionId: faker.string.uuid(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeTransaction() {
  return {
    totalAmount: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeTransactionComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: undefined,
    sourceType: OrderSourceType.WALK_IN,
    totalAmount: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
    isComplete: false,
  };
}
export function fakeShopData() {
  return {
    tax: undefined,
    name: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeShopDataComplete() {
  return {
    id: faker.string.uuid(),
    tax: undefined,
    name: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeKitchenTicket() {
  return {
    selectedMinutes: faker.number.int(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeKitchenTicketComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    orderId: faker.string.uuid(),
    status: 'making',
    selectedMinutes: faker.number.int(),
    startedAt: new Date(),
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeKitchenTicketItem() {
  return {
    productName: faker.lorem.words(5),
    quantity: faker.number.int(),
  };
}
export function fakeKitchenTicketItemComplete() {
  return {
    id: faker.string.uuid(),
    kitchenTicketId: faker.string.uuid(),
    productName: faker.lorem.words(5),
    quantity: faker.number.int(),
    sortOrder: 0,
  };
}
export function fakeExpense() {
  return {
    type: faker.helpers.arrayElement([ExpenseType.INVENTORY, ExpenseType.MANUAL] as const),
    title: faker.lorem.words(5),
    amount: faker.number.float(),
    notes: undefined,
    quantity: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeExpenseComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    type: faker.helpers.arrayElement([ExpenseType.INVENTORY, ExpenseType.MANUAL] as const),
    title: faker.lorem.words(5),
    amount: faker.number.float(),
    notes: undefined,
    occurredAt: new Date(),
    ingredientId: undefined,
    quantity: undefined,
    createdByUserId: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRider() {
  return {
    legalName: faker.lorem.words(5),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeRiderComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    employeeId: faker.string.uuid(),
    legalName: faker.lorem.words(5),
    idNumber: '',
    phone: '',
    onShift: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDelivery() {
  return {
    distanceKm: undefined,
    payPerKm: undefined,
    payAmount: undefined,
    cashCollected: undefined,
    customerLat: undefined,
    customerLng: undefined,
    assignedAt: undefined,
    pickedUpAt: undefined,
    closedAt: undefined,
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDeliveryComplete() {
  return {
    id: faker.string.uuid(),
    orderId: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    branchId: undefined,
    riderId: undefined,
    status: DeliveryStatus.QUEUED,
    distanceKm: undefined,
    payPerKm: undefined,
    payAmount: undefined,
    amountSettled: 0,
    cashDue: 0,
    cashCollected: undefined,
    customerName: '',
    customerPhone: '',
    addressLine: '',
    customerLat: undefined,
    customerLng: undefined,
    assignedAt: undefined,
    pickedUpAt: undefined,
    closedAt: undefined,
    createdAt: new Date(),
    updatedAt: faker.date.anytime(),
  };
}
export function fakeDeliveryEvent() {
  return {
    status: faker.helpers.arrayElement([DeliveryStatus.QUEUED, DeliveryStatus.READY, DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP, DeliveryStatus.DELIVERED, DeliveryStatus.FAILED, DeliveryStatus.CANCELED] as const),
    actorUserId: undefined,
    note: undefined,
  };
}
export function fakeDeliveryEventComplete() {
  return {
    id: faker.string.uuid(),
    deliveryId: faker.string.uuid(),
    status: faker.helpers.arrayElement([DeliveryStatus.QUEUED, DeliveryStatus.READY, DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP, DeliveryStatus.DELIVERED, DeliveryStatus.FAILED, DeliveryStatus.CANCELED] as const),
    actorUserId: undefined,
    note: undefined,
    createdAt: new Date(),
  };
}
export function fakeRiderPayment() {
  return {
    amount: faker.number.float(),
    createdById: undefined,
  };
}
export function fakeRiderPaymentComplete() {
  return {
    id: faker.string.uuid(),
    restaurantId: faker.string.uuid(),
    riderId: faker.string.uuid(),
    amount: faker.number.float(),
    paidAt: new Date(),
    createdById: undefined,
    createdAt: new Date(),
  };
}
