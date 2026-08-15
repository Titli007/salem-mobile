import { useEffect, useState } from "react";
import { CustomAlert, type CustomAlertProps } from "./CustomAlert";
import { customAlertService } from "@/services/customAlertService";

export function GlobalCustomAlert() {
  const [state, setState] = useState<CustomAlertProps>({
    visible: false,
    title: "",
    message: "",
  });

  useEffect(() => {
    const unsubscribe = customAlertService.subscribe((nextState) => {
      setState(nextState);
    });

    return unsubscribe;
  }, []);

  return <CustomAlert {...state} />;
}
