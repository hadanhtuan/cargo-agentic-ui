export const DEMO_TODAY = '2026-11-16';

export type OrderStatus =
  'late' | 'risk' | 'watch' | 'mitigated' | 'expedited' | 'rescheduled';

export type RecoveryKind = 'split' | 'air' | 'expedite' | 'reschedule';

export type TransportMode = 'Ocean' | 'Rail' | 'Road' | 'Air';

export type SlaTier = 'Gold' | 'Silver' | 'Standard';

export type EventState = 'done' | 'alert' | 'promise' | 'future';

export interface ShipmentEvent {
  date: string;
  label: string;
  state: EventState;
}

export interface StockLocation {
  site: string;
  units: number;
}

export interface ApprovalItem {
  label: string;
  value: string;
}

export interface RecoveryPlan {
  kind: RecoveryKind;
  title: string;
  description: string;
  arrives: string;
  extraCost: number;
  delayDaysAfter: number;
  recommended: boolean;
  approvalItems: ApprovalItem[];
  bookingReference: string;
  resultSummary: string;
  statusAfter: OrderStatus;
  noteAfter: string;
}

export interface OrderRecord {
  id: string;
  customer: string;
  keyAccount: boolean;
  contact: { name: string; role: string; email: string };
  from: string;
  to: string;
  carrier: string;
  mode: TransportMode;
  promised: string;
  eta: string;
  value: number;
  units: number;
  slaTier: SlaTier;
  status: OrderStatus;
  reason: string;
  shipmentReference: string;
  trackingSummary: string;
  carrierSummary: string;
  rootCause: string;
  customerNeed: string;
  lineStopRisk: 'likely' | 'possible' | 'unlikely';
  events: ShipmentEvent[];
  stock: StockLocation[];
  recoveryPlans: RecoveryPlan[];
}

export const SLA_PENALTY_RATE: Record<SlaTier, number> = {
  Gold: 0.015,
  Silver: 0.01,
  Standard: 0.005,
};

export const ORDER_SEED: readonly OrderRecord[] = [
  {
    id: 'SO-10482',
    customer: 'Müller Maschinenbau',
    keyAccount: true,
    contact: {
      name: 'Jonas Weber',
      role: 'Logistics',
      email: 'logistics@mueller-maschinenbau.de',
    },
    from: 'Shanghai',
    to: 'Hamburg',
    carrier: 'Northsea Line',
    mode: 'Ocean',
    promised: '2026-11-18',
    eta: '2026-11-23',
    value: 48200,
    units: 200,
    slaTier: 'Gold',
    status: 'late',
    reason: 'Customs hold',
    shipmentReference: 'Container NSLU 482193-0',
    trackingSummary: 'Container NSLU 482193-0 · held at Hamburg customs',
    carrierSummary: 'Northsea Line · release expected Fri, Nov 20',
    rootCause:
      'Container NSLU 482193-0 has been held by Hamburg customs since Fri, Nov 13 because the certificate of origin is missing. Northsea Line expects release on Fri, Nov 20. With the road leg, delivery moves to Mon, Nov 23.',
    customerNeed: 'Assembly line needs 40 units on Wed, Nov 18',
    lineStopRisk: 'likely',
    events: [
      { date: '2026-10-21', label: 'Departed Shanghai', state: 'done' },
      { date: '2026-11-12', label: 'Arrived in Hamburg', state: 'done' },
      { date: '2026-11-13', label: 'Held by customs', state: 'alert' },
      { date: '2026-11-18', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-20', label: 'Release, estimated', state: 'future' },
      { date: '2026-11-23', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [
      { site: 'Hamburg DC', units: 40 },
      { site: 'Shanghai plant', units: 400 },
    ],
    recoveryPlans: [
      {
        kind: 'split',
        title: 'Split shipment',
        description:
          'Send the 40 units in stock at Hamburg DC by road today. The other 160 follow once customs releases the container.',
        arrives: '2026-11-17',
        extraCost: 410,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Reserve stock', value: '40 units · Hamburg DC' },
          {
            label: 'Book transport',
            value: 'TransAlp Freight · pickup today 15:00',
          },
          { label: 'Arrives', value: 'Tue, Nov 17 · one day early' },
          {
            label: 'Rest of the order',
            value: '160 units after customs release · Mon, Nov 23',
          },
          { label: 'Extra cost', value: '€410 · cost center LOG-DE' },
        ],
        bookingReference: 'TA-55821',
        resultSummary: '40 units arrive Tue, Nov 17',
        statusAfter: 'mitigated',
        noteAfter: '40 of 200 units',
      },
      {
        kind: 'air',
        title: 'Air-freight replacement',
        description:
          'Fly 200 replacement units from the Shanghai plant. The held container goes into stock when it clears.',
        arrives: '2026-11-19',
        extraCost: 6800,
        delayDaysAfter: 1,
        recommended: false,
        approvalItems: [
          { label: 'Order replacement', value: '200 units · Shanghai plant' },
          { label: 'Book transport', value: 'SkyBridge Air · departs Tue' },
          { label: 'Arrives', value: 'Thu, Nov 19 · one day late' },
          { label: 'Extra cost', value: '€6,800 · cost center LOG-DE' },
        ],
        bookingReference: 'SB-20417',
        resultSummary: '200 units arrive Thu, Nov 19',
        statusAfter: 'expedited',
        noteAfter: 'by air',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description:
          'Keep the container, confirm Mon, Nov 23 to the customer and offer a 3% credit.',
        arrives: '2026-11-23',
        extraCost: 1446,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          {
            label: 'Confirm new date',
            value: 'Mon, Nov 23 · to Müller Maschinenbau',
          },
          { label: 'Issue credit note', value: '3% of order value · €1,446' },
          { label: 'Shipment', value: 'Container NSLU 482193-0 unchanged' },
        ],
        bookingReference: 'CN-3310',
        resultSummary: 'New date Mon, Nov 23 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10512',
    customer: 'Helix Pharma',
    keyAccount: true,
    contact: {
      name: 'Dr. Elena Ruiz',
      role: 'Supply Chain',
      email: 'elena.ruiz@helix-pharma.es',
    },
    from: 'Basel',
    to: 'Madrid',
    carrier: 'Helvetic Rail',
    mode: 'Rail',
    promised: '2026-11-20',
    eta: '2026-11-23',
    value: 54100,
    units: 60,
    slaTier: 'Gold',
    status: 'late',
    reason: 'Missed rail connection',
    shipmentReference: 'Wagon HR-77120',
    trackingSummary: 'Wagon HR-77120 · parked in Lyon yard',
    carrierSummary: 'Helvetic Rail · next Lyon–Madrid slot Sat, Nov 21',
    rootCause:
      'Wagon HR-77120 missed its Lyon connection on Sun, Nov 15 after a signal fault. The next free slot to Madrid is Sat, Nov 21, so delivery moves to Mon, Nov 23.',
    customerNeed: 'Hospital tender starts deliveries on Fri, Nov 20',
    lineStopRisk: 'possible',
    events: [
      { date: '2026-11-13', label: 'Departed Basel', state: 'done' },
      {
        date: '2026-11-15',
        label: 'Missed connection in Lyon',
        state: 'alert',
      },
      { date: '2026-11-20', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-21', label: 'Next rail slot, booked', state: 'future' },
      { date: '2026-11-23', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [{ site: 'Barcelona hub', units: 40 }],
    recoveryPlans: [
      {
        kind: 'split',
        title: 'Split from Barcelona',
        description:
          'Ship 40 pallets from the Barcelona hub by cooled truck. The remaining 20 follow by rail.',
        arrives: '2026-11-19',
        extraCost: 890,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Reserve stock', value: '40 pallets · Barcelona hub' },
          { label: 'Book transport', value: 'Iberia Cold · pickup Tue 07:00' },
          { label: 'Arrives', value: 'Thu, Nov 19 · one day early' },
          { label: 'Extra cost', value: '€890 · cost center LOG-ES' },
        ],
        bookingReference: 'IC-40912',
        resultSummary: '40 pallets arrive Thu, Nov 19',
        statusAfter: 'mitigated',
        noteAfter: '40 of 60 pallets',
      },
      {
        kind: 'expedite',
        title: 'Cooled road transfer',
        description:
          'Move the wagon load onto a cooled truck in Lyon and drive it straight to Madrid.',
        arrives: '2026-11-20',
        extraCost: 3200,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          { label: 'Transload', value: 'Lyon yard · Tue morning' },
          { label: 'Book transport', value: 'Rhône Logistics · cooled 40 t' },
          { label: 'Arrives', value: 'Fri, Nov 20 · on time' },
          { label: 'Extra cost', value: '€3,200 · cost center LOG-ES' },
        ],
        bookingReference: 'RL-88310',
        resultSummary: 'Full load arrives Fri, Nov 20',
        statusAfter: 'expedited',
        noteAfter: 'by road from Lyon',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description:
          'Keep the rail slot, confirm Mon, Nov 23 and offer a 3% credit.',
        arrives: '2026-11-23',
        extraCost: 1623,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          { label: 'Confirm new date', value: 'Mon, Nov 23 · to Helix Pharma' },
          { label: 'Issue credit note', value: '3% of order value · €1,623' },
        ],
        bookingReference: 'CN-3311',
        resultSummary: 'New date Mon, Nov 23 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10491',
    customer: 'Alpine Medical',
    keyAccount: true,
    contact: {
      name: 'Lukas Gruber',
      role: 'Operations',
      email: 'lukas.gruber@alpine-medical.at',
    },
    from: 'Hamburg',
    to: 'Vienna',
    carrier: 'Danube Freight',
    mode: 'Road',
    promised: '2026-11-17',
    eta: '2026-11-19',
    value: 31400,
    units: 18,
    slaTier: 'Gold',
    status: 'late',
    reason: 'Vehicle breakdown',
    shipmentReference: 'Truck DF-2291',
    trackingSummary: 'Truck DF-2291 · stopped near Nuremberg',
    carrierSummary: 'Danube Freight · replacement truck on Wed, Nov 18',
    rootCause:
      'Truck DF-2291 broke down near Nuremberg on Sun, Nov 15. Danube Freight can send a replacement truck on Wed, Nov 18, so delivery moves to Thu, Nov 19.',
    customerNeed: 'Clinic installation is planned for Tue, Nov 17',
    lineStopRisk: 'possible',
    events: [
      { date: '2026-11-14', label: 'Picked up in Hamburg', state: 'done' },
      { date: '2026-11-15', label: 'Breakdown near Nuremberg', state: 'alert' },
      { date: '2026-11-17', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-18', label: 'Replacement truck', state: 'future' },
      { date: '2026-11-19', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [],
    recoveryPlans: [
      {
        kind: 'expedite',
        title: 'Express van transfer',
        description:
          'Send two express vans from the Nuremberg hub today to pick up the load and drive overnight.',
        arrives: '2026-11-17',
        extraCost: 640,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Book transport', value: '2 express vans · Nuremberg hub' },
          { label: 'Pickup', value: 'Today 14:00 · at the broken truck' },
          { label: 'Arrives', value: 'Tue, Nov 17 · on time' },
          { label: 'Extra cost', value: '€640 · cost center LOG-AT' },
        ],
        bookingReference: 'EX-11872',
        resultSummary: 'Full load arrives Tue, Nov 17',
        statusAfter: 'expedited',
        noteAfter: 'express vans',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description:
          'Wait for the replacement truck, confirm Thu, Nov 19 and offer a 2% credit.',
        arrives: '2026-11-19',
        extraCost: 628,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          {
            label: 'Confirm new date',
            value: 'Thu, Nov 19 · to Alpine Medical',
          },
          { label: 'Issue credit note', value: '2% of order value · €628' },
        ],
        bookingReference: 'CN-3312',
        resultSummary: 'New date Thu, Nov 19 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10477',
    customer: 'Nordwind Retail',
    keyAccount: true,
    contact: {
      name: 'Mia Hansen',
      role: 'Store Logistics',
      email: 'mia.hansen@nordwind-retail.de',
    },
    from: 'Rotterdam',
    to: 'Munich',
    carrier: 'TransAlp Freight',
    mode: 'Road',
    promised: '2026-11-19',
    eta: '2026-11-20',
    value: 12900,
    units: 26,
    slaTier: 'Silver',
    status: 'risk',
    reason: 'Dock slot moved',
    shipmentReference: 'Truck TA-5521',
    trackingSummary: 'Truck TA-5521 · on schedule near Cologne',
    carrierSummary: 'TransAlp Freight · Munich dock slot moved to Fri',
    rootCause:
      'The Munich warehouse moved the unloading slot for truck TA-5521 from Thu, Nov 19 to Fri, Nov 20. The truck itself is on schedule.',
    customerNeed: 'Store opening stock is needed by Fri, Nov 20',
    lineStopRisk: 'unlikely',
    events: [
      { date: '2026-11-15', label: 'Picked up in Rotterdam', state: 'done' },
      { date: '2026-11-16', label: 'Dock slot moved', state: 'alert' },
      { date: '2026-11-19', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-20', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [],
    recoveryPlans: [
      {
        kind: 'expedite',
        title: 'Evening dock slot',
        description:
          'Pay the warehouse for an evening slot on Thu, Nov 19 so the truck unloads on time.',
        arrives: '2026-11-19',
        extraCost: 180,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Book dock slot', value: 'Munich DC · Thu 19:00' },
          { label: 'Arrives', value: 'Thu, Nov 19 · on time' },
          { label: 'Extra cost', value: '€180 · cost center LOG-DE' },
        ],
        bookingReference: 'DS-0719',
        resultSummary: 'Unloading Thu, Nov 19 at 19:00',
        statusAfter: 'mitigated',
        noteAfter: 'evening slot',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description: 'Confirm Fri, Nov 20 and offer a 2% credit.',
        arrives: '2026-11-20',
        extraCost: 258,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          {
            label: 'Confirm new date',
            value: 'Fri, Nov 20 · to Nordwind Retail',
          },
          { label: 'Issue credit note', value: '2% of order value · €258' },
        ],
        bookingReference: 'CN-3313',
        resultSummary: 'New date Fri, Nov 20 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10466',
    customer: 'Baltic Home',
    keyAccount: false,
    contact: {
      name: 'Piotr Nowak',
      role: 'Buyer',
      email: 'piotr.nowak@baltic-home.pl',
    },
    from: 'Gdańsk',
    to: 'Berlin',
    carrier: 'Amber Road',
    mode: 'Road',
    promised: '2026-11-19',
    eta: '2026-11-20',
    value: 6300,
    units: 40,
    slaTier: 'Standard',
    status: 'risk',
    reason: 'Late loading',
    shipmentReference: 'Truck AR-3307',
    trackingSummary: 'Truck AR-3307 · still at the Gdańsk warehouse',
    carrierSummary: 'Amber Road · departure moved to Wed',
    rootCause:
      'Loading in Gdańsk slipped by a day because of a forklift shortage, so truck AR-3307 leaves on Wed, Nov 18 and arrives Fri, Nov 20.',
    customerNeed: 'No hard deadline beyond the promised date',
    lineStopRisk: 'unlikely',
    events: [
      { date: '2026-11-16', label: 'Loading delayed', state: 'alert' },
      { date: '2026-11-18', label: 'Departure, planned', state: 'future' },
      { date: '2026-11-19', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-20', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [],
    recoveryPlans: [
      {
        kind: 'expedite',
        title: 'Direct truck',
        description: 'Skip the Poznań cross-dock and drive straight to Berlin.',
        arrives: '2026-11-19',
        extraCost: 220,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Change route', value: 'Gdańsk → Berlin direct' },
          { label: 'Arrives', value: 'Thu, Nov 19 · on time' },
          { label: 'Extra cost', value: '€220 · cost center LOG-PL' },
        ],
        bookingReference: 'AR-3307D',
        resultSummary: 'Arrives Thu, Nov 19',
        statusAfter: 'expedited',
        noteAfter: 'direct route',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description: 'Confirm Fri, Nov 20 and offer a 2% credit.',
        arrives: '2026-11-20',
        extraCost: 126,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          { label: 'Confirm new date', value: 'Fri, Nov 20 · to Baltic Home' },
          { label: 'Issue credit note', value: '2% of order value · €126' },
        ],
        bookingReference: 'CN-3314',
        resultSummary: 'New date Fri, Nov 20 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10499',
    customer: 'Kontor Office',
    keyAccount: false,
    contact: {
      name: 'Jana Svoboda',
      role: 'Office Manager',
      email: 'jana.svoboda@kontor-office.cz',
    },
    from: 'Bremen',
    to: 'Prague',
    carrier: 'Elbe Cargo',
    mode: 'Road',
    promised: '2026-11-18',
    eta: '2026-11-19',
    value: 4850,
    units: 30,
    slaTier: 'Standard',
    status: 'risk',
    reason: 'Capacity shortfall',
    shipmentReference: 'Booking EC-9921',
    trackingSummary: 'Booking EC-9921 · not yet picked up',
    carrierSummary: 'Elbe Cargo · no truck free before Tue',
    rootCause:
      'Elbe Cargo has no free truck in Bremen before Tue, Nov 17, which pushes delivery to Thu, Nov 19.',
    customerNeed: 'No hard deadline beyond the promised date',
    lineStopRisk: 'unlikely',
    events: [
      { date: '2026-11-16', label: 'Pickup postponed', state: 'alert' },
      { date: '2026-11-17', label: 'Pickup, planned', state: 'future' },
      { date: '2026-11-18', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-19', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [{ site: 'Dresden DC', units: 15 }],
    recoveryPlans: [
      {
        kind: 'split',
        title: 'Split from Dresden',
        description:
          'Send 15 units from Dresden DC today. The rest follows on Thu.',
        arrives: '2026-11-18',
        extraCost: 150,
        delayDaysAfter: 0,
        recommended: true,
        approvalItems: [
          { label: 'Reserve stock', value: '15 units · Dresden DC' },
          { label: 'Arrives', value: 'Wed, Nov 18 · on time' },
          { label: 'Extra cost', value: '€150 · cost center LOG-CZ' },
        ],
        bookingReference: 'EC-9921S',
        resultSummary: '15 units arrive Wed, Nov 18',
        statusAfter: 'mitigated',
        noteAfter: '15 of 30 units',
      },
      {
        kind: 'reschedule',
        title: 'Reschedule with credit',
        description: 'Confirm Thu, Nov 19 and offer a 2% credit.',
        arrives: '2026-11-19',
        extraCost: 97,
        delayDaysAfter: 0,
        recommended: false,
        approvalItems: [
          {
            label: 'Confirm new date',
            value: 'Thu, Nov 19 · to Kontor Office',
          },
          { label: 'Issue credit note', value: '2% of order value · €97' },
        ],
        bookingReference: 'CN-3315',
        resultSummary: 'New date Thu, Nov 19 · credit note issued',
        statusAfter: 'rescheduled',
        noteAfter: 'agreed date',
      },
    ],
  },
  {
    id: 'SO-10503',
    customer: 'Ferro Components',
    keyAccount: true,
    contact: {
      name: 'Claire Martin',
      role: 'Procurement',
      email: 'claire.martin@ferro-components.fr',
    },
    from: 'Antwerp',
    to: 'Lyon',
    carrier: 'Rhône Logistics',
    mode: 'Road',
    promised: '2026-11-20',
    eta: '2026-11-20',
    value: 22750,
    units: 80,
    slaTier: 'Silver',
    status: 'watch',
    reason: 'Port congestion',
    shipmentReference: 'Container MSKU 220871-4',
    trackingSummary: 'Container MSKU 220871-4 · waiting at Antwerp terminal',
    carrierSummary: 'Rhône Logistics · pickup slot Tue, still on plan',
    rootCause:
      'Antwerp terminals are congested, but the pickup slot on Tue, Nov 17 still holds. Delivery is on plan for Fri, Nov 20.',
    customerNeed: 'No hard deadline beyond the promised date',
    lineStopRisk: 'unlikely',
    events: [
      { date: '2026-11-14', label: 'Discharged in Antwerp', state: 'done' },
      { date: '2026-11-17', label: 'Pickup slot', state: 'future' },
      { date: '2026-11-20', label: 'Promised to customer', state: 'promise' },
      { date: '2026-11-20', label: 'Delivery, estimated', state: 'future' },
    ],
    stock: [],
    recoveryPlans: [],
  },
];
