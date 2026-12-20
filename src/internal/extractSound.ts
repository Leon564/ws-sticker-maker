import { tmpdir } from 'os'
import { join } from 'path'
import { randomBytes } from 'crypto'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs-extra'
import { path as ffmpegPath } from '@ffmpeg-installer/ffmpeg'
import Ffmpeg from 'fluent-ffmpeg'
import { SoundOptions } from '../interfaces/types'
Ffmpeg.setFfmpegPath(ffmpegPath)

/** WhatsApp drops a sticker sound larger than 1 MB or longer than 30 seconds */
export const MAX_SOUND_BYTES = 1000000
export const MAX_SOUND_SECONDS = 30

const tempPath = (ext: string) =>
  join(tmpdir(), `${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`)

const removeFile = (file: string) => {
  if (existsSync(file)) unlinkSync(file)
}

/**
 * Extracts a video's audio track as Ogg Opus, the format WhatsApp plays in a
 * sticker with sound. Resolves null when the video has no audio track, or when
 * the encoded sound would still be over WhatsApp's 1 MB limit.
 */
export const extractSound = async (
  video: Buffer | string,
  options: SoundOptions = {}
): Promise<Buffer | null> => {
  const duration = Math.min(options.duration || 10, MAX_SOUND_SECONDS)
  const bitrate = options.bitrate || 64

  let input = video as string
  const isBuffer = Buffer.isBuffer(video)
  if (isBuffer) {
    input = tempPath('video')
    writeFileSync(input, video)
  }
  const output = tempPath('ogg')

  try {
    const hasAudio = await new Promise<boolean>((resolve, reject) => {
      Ffmpeg(input)
        .noVideo()
        .duration(duration)
        .audioCodec('libopus')
        .audioBitrate(bitrate)
        .audioChannels(1)
        .format('ogg')
        .output(output)
        .on('end', () => resolve(true))
        .on('error', (error: Error) => {
          // ffmpeg refuses to write a file that has no stream to put in it
          if (/does not contain any stream|matches no streams/i.test(error.message)) {
            resolve(false)
          } else {
            reject(error)
          }
        })
        .run()
    })
    if (!hasAudio || !existsSync(output)) return null

    const sound = readFileSync(output)
    if (!sound.length || sound.length > MAX_SOUND_BYTES) return null
    return sound
  } finally {
    removeFile(output)
    if (isBuffer) removeFile(input)
  }
}

export default extractSound
