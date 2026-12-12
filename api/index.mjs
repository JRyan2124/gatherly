import { appHandler } from '../app.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default function handler(req, res) {
  return appHandler(req, res);
}
