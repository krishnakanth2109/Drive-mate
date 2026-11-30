import multer from 'multer';
import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError.js';

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
];

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const avatarMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AVATAR_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (ALLOWED_AVATAR_MIME_TYPES.includes(mime)) {
      cb(null, true);
    } else {
      cb(
        new ApiError(
          400,
          'Invalid image format. Allowed formats: JPG, JPEG, PNG, WEBP, HEIC.'
        ) as any,
        false
      );
    }
  },
});

export function avatarUploadMiddleware(req: Request, res: Response, next: NextFunction) {
  const uploader = avatarMulter.single('avatar');
  uploader(req, res, (err: any) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(400, 'Profile photo must be 5 MB or smaller.'));
      }
      return next(new ApiError(400, `Upload error: ${err.message}`));
    }
    return next(err);
  });
}
