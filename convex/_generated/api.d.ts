/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assistantAccess from "../assistantAccess.js";
import type * as athleteClock from "../athleteClock.js";
import type * as authHelpers from "../authHelpers.js";
import type * as blockCompletion from "../blockCompletion.js";
import type * as bugIntake from "../bugIntake.js";
import type * as chatChanges from "../chatChanges.js";
import type * as chatHands from "../chatHands.js";
import type * as chatHandsCore from "../chatHandsCore.js";
import type * as chatPlan from "../chatPlan.js";
import type * as clerkOAuth from "../clerkOAuth.js";
import type * as clerkWebhook from "../clerkWebhook.js";
import type * as contact from "../contact.js";
import type * as crons from "../crons.js";
import type * as debug from "../debug.js";
import type * as doseUnits from "../doseUnits.js";
import type * as doses from "../doses.js";
import type * as draftStore from "../draftStore.js";
import type * as draftValidators from "../draftValidators.js";
import type * as e2e from "../e2e.js";
import type * as equipmentCatalog from "../equipmentCatalog.js";
import type * as equipmentFixture from "../equipmentFixture.js";
import type * as equipmentValidators from "../equipmentValidators.js";
import type * as exerciseFamilies from "../exerciseFamilies.js";
import type * as exerciseSelection from "../exerciseSelection.js";
import type * as exercises from "../exercises.js";
import type * as feedback from "../feedback.js";
import type * as feedbackDelivery from "../feedbackDelivery.js";
import type * as feedbackNotificationTables from "../feedbackNotificationTables.js";
import type * as feedbackNotifications from "../feedbackNotifications.js";
import type * as feedbackRelay from "../feedbackRelay.js";
import type * as fieldPositionPools from "../fieldPositionPools.js";
import type * as fitRows from "../fitRows.js";
import type * as founderAccess from "../founderAccess.js";
import type * as founderPage from "../founderPage.js";
import type * as founderSources from "../founderSources.js";
import type * as gearFit from "../gearFit.js";
import type * as generateTemplates from "../generateTemplates.js";
import type * as gppWorkoutSessions from "../gppWorkoutSessions.js";
import type * as homeWeights from "../homeWeights.js";
import type * as http from "../http.js";
import type * as intakeValidators from "../intakeValidators.js";
import type * as intensityScaling from "../intensityScaling.js";
import type * as mcpAuth from "../mcpAuth.js";
import type * as mcpProtocol from "../mcpProtocol.js";
import type * as migrations from "../migrations.js";
import type * as migrations_migrateAgeGroups from "../migrations/migrateAgeGroups.js";
import type * as migrations_migrateTemplates from "../migrations/migrateTemplates.js";
import type * as movementPatterns from "../movementPatterns.js";
import type * as onboarding from "../onboarding.js";
import type * as phaseUnlocks from "../phaseUnlocks.js";
import type * as pilotMetrics from "../pilotMetrics.js";
import type * as planRefresh from "../planRefresh.js";
import type * as positionCategories from "../positionCategories.js";
import type * as programCompletion from "../programCompletion.js";
import type * as programShape from "../programShape.js";
import type * as programTemplates from "../programTemplates.js";
import type * as relatedLoads from "../relatedLoads.js";
import type * as scheduleOverrides from "../scheduleOverrides.js";
import type * as seed from "../seed.js";
import type * as seedData from "../seedData.js";
import type * as sessionEdits from "../sessionEdits.js";
import type * as slotDates from "../slotDates.js";
import type * as sports from "../sports.js";
import type * as startPlan from "../startPlan.js";
import type * as streak from "../streak.js";
import type * as suggestedLoads from "../suggestedLoads.js";
import type * as telemetry from "../telemetry.js";
import type * as trainingDays from "../trainingDays.js";
import type * as trainingDaysChange from "../trainingDaysChange.js";
import type * as userMaxes from "../userMaxes.js";
import type * as userPrograms from "../userPrograms.js";
import type * as users from "../users.js";
import type * as waitlist from "../waitlist.js";
import type * as warmupSequences from "../warmupSequences.js";
import type * as weekMapping from "../weekMapping.js";
import type * as workoutCalendar from "../workoutCalendar.js";
import type * as workoutDrafts from "../workoutDrafts.js";
import type * as workoutEquipment from "../workoutEquipment.js";
import type * as workoutFinish from "../workoutFinish.js";
import type * as workoutRows from "../workoutRows.js";
import type * as workoutSessions from "../workoutSessions.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assistantAccess: typeof assistantAccess;
  athleteClock: typeof athleteClock;
  authHelpers: typeof authHelpers;
  blockCompletion: typeof blockCompletion;
  bugIntake: typeof bugIntake;
  chatChanges: typeof chatChanges;
  chatHands: typeof chatHands;
  chatHandsCore: typeof chatHandsCore;
  chatPlan: typeof chatPlan;
  clerkOAuth: typeof clerkOAuth;
  clerkWebhook: typeof clerkWebhook;
  contact: typeof contact;
  crons: typeof crons;
  debug: typeof debug;
  doseUnits: typeof doseUnits;
  doses: typeof doses;
  draftStore: typeof draftStore;
  draftValidators: typeof draftValidators;
  e2e: typeof e2e;
  equipmentCatalog: typeof equipmentCatalog;
  equipmentFixture: typeof equipmentFixture;
  equipmentValidators: typeof equipmentValidators;
  exerciseFamilies: typeof exerciseFamilies;
  exerciseSelection: typeof exerciseSelection;
  exercises: typeof exercises;
  feedback: typeof feedback;
  feedbackDelivery: typeof feedbackDelivery;
  feedbackNotificationTables: typeof feedbackNotificationTables;
  feedbackNotifications: typeof feedbackNotifications;
  feedbackRelay: typeof feedbackRelay;
  fieldPositionPools: typeof fieldPositionPools;
  fitRows: typeof fitRows;
  founderAccess: typeof founderAccess;
  founderPage: typeof founderPage;
  founderSources: typeof founderSources;
  gearFit: typeof gearFit;
  generateTemplates: typeof generateTemplates;
  gppWorkoutSessions: typeof gppWorkoutSessions;
  homeWeights: typeof homeWeights;
  http: typeof http;
  intakeValidators: typeof intakeValidators;
  intensityScaling: typeof intensityScaling;
  mcpAuth: typeof mcpAuth;
  mcpProtocol: typeof mcpProtocol;
  migrations: typeof migrations;
  "migrations/migrateAgeGroups": typeof migrations_migrateAgeGroups;
  "migrations/migrateTemplates": typeof migrations_migrateTemplates;
  movementPatterns: typeof movementPatterns;
  onboarding: typeof onboarding;
  phaseUnlocks: typeof phaseUnlocks;
  pilotMetrics: typeof pilotMetrics;
  planRefresh: typeof planRefresh;
  positionCategories: typeof positionCategories;
  programCompletion: typeof programCompletion;
  programShape: typeof programShape;
  programTemplates: typeof programTemplates;
  relatedLoads: typeof relatedLoads;
  scheduleOverrides: typeof scheduleOverrides;
  seed: typeof seed;
  seedData: typeof seedData;
  sessionEdits: typeof sessionEdits;
  slotDates: typeof slotDates;
  sports: typeof sports;
  startPlan: typeof startPlan;
  streak: typeof streak;
  suggestedLoads: typeof suggestedLoads;
  telemetry: typeof telemetry;
  trainingDays: typeof trainingDays;
  trainingDaysChange: typeof trainingDaysChange;
  userMaxes: typeof userMaxes;
  userPrograms: typeof userPrograms;
  users: typeof users;
  waitlist: typeof waitlist;
  warmupSequences: typeof warmupSequences;
  weekMapping: typeof weekMapping;
  workoutCalendar: typeof workoutCalendar;
  workoutDrafts: typeof workoutDrafts;
  workoutEquipment: typeof workoutEquipment;
  workoutFinish: typeof workoutFinish;
  workoutRows: typeof workoutRows;
  workoutSessions: typeof workoutSessions;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
