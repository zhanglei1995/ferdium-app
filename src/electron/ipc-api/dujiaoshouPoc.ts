import { ipcMain } from 'electron';

type DujiaoshouPocLogPayload = {
  message: string;
  data?: unknown;
};

export default () => {
  ipcMain.on(
    'dujiaoshou-poc-log',
    (_event, payload: DujiaoshouPocLogPayload) => {
      // Keep this visible in the terminal used to start Ferdium during POC work.
      // eslint-disable-next-line no-console
      console.info(
        `[DujiaoshouPoc] ${payload.message}`,
        payload.data === undefined ? '' : payload.data,
      );
    },
  );
};
