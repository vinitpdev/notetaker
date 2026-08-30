import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "openrouter_api_key";

async function canUseSecureStore(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function getOpenRouterKey(): Promise<string | null> {
  if (await canUseSecureStore()) {
    return SecureStore.getItemAsync(KEY);
  }
  return AsyncStorage.getItem(KEY);
}

export async function setOpenRouterKey(value: string | null): Promise<void> {
  const trimmed = value?.trim() || null;
  if (await canUseSecureStore()) {
    if (trimmed) await SecureStore.setItemAsync(KEY, trimmed);
    else await SecureStore.deleteItemAsync(KEY);
    return;
  }
  if (trimmed) await AsyncStorage.setItem(KEY, trimmed);
  else await AsyncStorage.removeItem(KEY);
}
