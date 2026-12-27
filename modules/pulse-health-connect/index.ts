import { requireNativeModule } from "expo-modules-core";

/** The Blood engine view of Health Connect: steps and sleep per day, read in Kotlin, handed to libhcv.so. */
export default requireNativeModule("HealthConnectBridge");
