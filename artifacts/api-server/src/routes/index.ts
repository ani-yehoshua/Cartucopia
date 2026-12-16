import { Router, type IRouter } from "express";
import healthRouter from "./health";
import pantryRouter from "./pantry";
import authRouter from "./auth";
import householdRouter from "./household";
import weeklyPlanningRouter from "./weekly-planning";
import friendsRouter from "./friends";
import friendContentRouter from "./friend-content";
import storageRouter from "./storage";
import receiptUploadsRouter from "./receipt-uploads";
import recipeLinksRouter from "./recipe-links";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(householdRouter);
router.use(weeklyPlanningRouter);
router.use(friendsRouter);
router.use(friendContentRouter);
router.use(storageRouter);
router.use(receiptUploadsRouter);
router.use(recipeLinksRouter);
router.use(pantryRouter);

export default router;
