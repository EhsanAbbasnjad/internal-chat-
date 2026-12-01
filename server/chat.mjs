import { createHash } from 'node:crypto';
import express from 'express';
import { ObjectId } from 'mongodb';

const idPattern = /^[a-f0-9]{24}$/;
const reactions = ['👍', '❤️', '😂', '👀', '🎉', '🙌'];
const pageSize = 40;
const metadataOnly = { 'attachment.data': 0 };

const problem = (res, status, error) => res.status(status).json({ error });
const publicPerson = ({ _id, username, displayName }) => ({ id: _id.toHexString(), username, displayName });

function renderMessage(message) {
  const { _id, text, author, to, attachment, replyTo, createdAt, editedAt, deletedAt, reactions } = message;
  return {
    id: _id.toHexString(),
    text,
    author,
    to,
    createdAt,
    editedAt,
    deletedAt,
    replyTo,
    version: message.version || 0,
    attachment: attachment && { name: attachment.name, type: attachment.type, size: attachment.size },
    reactions: reactions || {},
  };
}

function imageType(bytes) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  return 'application/octet-stream';
}

function voiceType(bytes) {
  if (bytes.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))) return 'audio/webm';
  if (bytes.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg';
  if (bytes.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4';
  return null;
}

function readAttachment(input, maxAttachmentBytes) {
  if (!input || typeof input.name !== 'string' || typeof input.data !== 'string') return null;
  const name = input.name
    .split(/[\\/]/)
    .at(-1)
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 180);
  if (!name || !input.data || input.data.length > Math.ceil(maxAttachmentBytes / 3) * 4) return null;
  const data = Buffer.from(input.data, 'base64');
  if (!data.length || data.length > maxAttachmentBytes || data.toString('base64') !== input.data) return null;
  const type = input.voice === true ? voiceType(data) : imageType(data);
  if (!type) return null;
  return { name, type, size: data.length, hash: createHash('sha256').update(data).digest('hex'), data };
}

export async function registerChat(
  api,
  db,
  { identify, chatOnly, publishMessage, publishPersonal, maxAttachmentBytes },
) {
  const users = db.collection('users');
  const messages = db.collection('messages');
  const saved = db.collection('saved_messages');
  await Promise.all([
    messages.createIndex({ room: 1, _id: -1 }),
    messages.createIndex({ 'author.id': 1, requestId: 1 }, { unique: true }),
    saved.createIndex({ userId: 1, messageId: 1 }, { unique: true }),
    saved.createIndex({ userId: 1, savedAt: -1 }),
  ]);

  const roomKey = (me, peer) => (peer === 'general' ? peer : [me, peer].sort().join(':'));
  const availablePeople = (account) =>
    users
      .find({ _id: { $ne: account._id }, active: true, canChat: true })
      .project({ username: 1, displayName: 1 })
      .sort({ displayName: 1, username: 1 })
      .map(publicPerson)
      .toArray();

  async function getRoom(req, res, next) {
    const peer = req.params.peer;
    const me = req.account._id.toHexString();
    if (
      peer !== 'general' &&
      (!idPattern.test(peer) ||
        peer === me ||
        !(await users.findOne(
          { _id: new ObjectId(peer), active: true, canChat: true },
          { projection: { _id: 1 } },
        )))
    ) {
      return problem(res, 404, 'This conversation is unavailable.');
    }
    req.room = roomKey(me, peer);
    req.peerId = peer === 'general' ? null : peer;
    next();
  }

  function getMessageId(req, res, next) {
    if (!idPattern.test(req.params.id)) return problem(res, 404, 'Message not found.');
    req.messageQuery = { _id: new ObjectId(req.params.id), room: req.room, deletedAt: { $exists: false } };
    next();
  }

  async function withReplies(batch) {
    const ids = [...new Set(batch.map((message) => message.replyTo).filter(Boolean))].map(
      (id) => new ObjectId(id),
    );
    const replies = ids.length
      ? await messages
          .find({ _id: { $in: ids } })
          .project(metadataOnly)
          .toArray()
      : [];
    const byId = new Map(replies.map((reply) => [reply._id.toHexString(), reply]));
    return batch.map((message) => {
      const payload = renderMessage(message);
      const reply = byId.get(message.replyTo);
      if (reply)
        payload.reply = {
          author: reply.author.displayName,
          text: reply.deletedAt
            ? 'Message deleted'
            : (reply.text || reply.attachment?.name || '').slice(0, 160),
        };
      return payload;
    });
  }

  api.get('/inbox', identify, chatOnly, async (req, res) => {
    const me = req.account._id.toHexString();
    const people = await availablePeople(req.account);
    const roomIds = ['general', ...people.map((person) => roomKey(me, person.id))];
    const recent = await messages
      .aggregate([
        { $match: { room: { $in: roomIds } } },
        { $sort: { room: 1, _id: -1 } },
        {
          $group: {
            _id: '$room',
            id: { $first: '$_id' },
            text: { $first: '$text' },
            author: { $first: '$author' },
            createdAt: { $first: '$createdAt' },
            deletedAt: { $first: '$deletedAt' },
            attachmentName: { $first: '$attachment.name' },
            attachmentType: { $first: '$attachment.type' },
          },
        },
      ])
      .toArray();
    const byRoom = new Map(recent.map((result) => [result._id, result]));
    const pinned = new Set(req.account.pinnedChats || []);
    const readThrough = req.account.readThrough || {};
    const chats = [{ id: 'general', displayName: 'General' }, ...people].map((person) => {
      const message = byRoom.get(roomKey(me, person.id));
      const latest = message
        ? {
            ...message,
            id: message.id.toHexString(),
            _id: undefined,
            text: message.deletedAt ? 'Message deleted' : message.text,
          }
        : null;
      return {
        ...person,
        latest,
        pinned: pinned.has(person.id),
        unread: Boolean(latest && latest.author.id !== me && latest.id > (readThrough[person.id] || '')),
      };
    });
    res.json({ chats });
  });

  api.patch('/chats/:peer', identify, chatOnly, getRoom, async (req, res) => {
    const { pinned, readThrough } = req.body || {};
    const peer = req.params.peer;
    const update = {};
    if (typeof pinned === 'boolean') update[pinned ? '$addToSet' : '$pull'] = { pinnedChats: peer };
    if (typeof readThrough === 'string' && idPattern.test(readThrough)) {
      if (
        !(await messages.findOne(
          { _id: new ObjectId(readThrough), room: req.room },
          { projection: { _id: 1 } },
        ))
      ) {
        return problem(res, 404, 'Message not found.');
      }
      update.$max = { [`readThrough.${peer}`]: readThrough };
    }
    if (!Object.keys(update).length) return problem(res, 400, 'Choose a conversation setting.');
    const result = await users.updateOne({ _id: req.account._id }, update);
    if (result.modifiedCount) publishPersonal(req.account._id, 'inbox');
    res.sendStatus(204);
  });

  api.get('/saved', identify, chatOnly, async (req, res) => {
    const me = req.account._id.toHexString();
    const people = await availablePeople(req.account);
    const roomIds = ['general', ...people.map((person) => roomKey(me, person.id))];
    const records = await saved
      .aggregate([
        { $match: { userId: req.account._id } },
        { $sort: { savedAt: -1 } },
        {
          $lookup: {
            from: 'messages',
            localField: 'messageId',
            foreignField: '_id',
            as: 'message',
            pipeline: [
              { $match: { room: { $in: roomIds }, deletedAt: { $exists: false } } },
              { $project: metadataOnly },
            ],
          },
        },
        { $unwind: '$message' },
      ])
      .toArray();
    res.json({ messages: records.map(({ message }) => renderMessage(message)) });
  });

  api.get('/messages/:peer', identify, chatOnly, getRoom, async (req, res) => {
    const { before, after, q } = req.query;
    const cursor = before ?? after;
    if (
      (before !== undefined && after !== undefined) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !idPattern.test(cursor)))
    ) {
      return problem(res, 400, 'The message cursor is invalid.');
    }
    const query = { room: req.room };
    if (before) query._id = { $lt: new ObjectId(before) };
    if (after) query._id = { $gt: new ObjectId(after) };
    if (q !== undefined) {
      if (typeof q !== 'string' || !q.trim() || q.length > 150)
        return problem(res, 400, 'Enter a search term.');
      const pattern = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
      query.$or = [{ text: pattern }, { 'attachment.name': pattern }];
      query.deletedAt = { $exists: false };
    }
    const batch = await messages
      .find(query)
      .project(metadataOnly)
      .sort({ _id: after ? 1 : -1 })
      .limit(pageSize + 1)
      .toArray();
    const page = batch.slice(0, pageSize);
    if (!after && q === undefined) page.reverse();
    res.json({ messages: await withReplies(page), hasMore: batch.length > pageSize });
  });

  api.post(
    '/messages/:peer',
    identify,
    chatOnly,
    getRoom,
    express.json({ limit: Math.ceil(maxAttachmentBytes / 3) * 4 + 32 * 1024 }),
    async (req, res) => {
      const raw = req.body || {};
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      const attachment =
        raw.attachment === undefined ? undefined : readAttachment(raw.attachment, maxAttachmentBytes);
      if (attachment === null)
        return problem(res, 400, `Choose a file up to ${maxAttachmentBytes / 1024 ** 2} MB.`);
      if ((!text && !attachment) || text.length > 4000)
        return problem(res, 400, 'Enter a message up to 4,000 characters or attach a file.');
      if (typeof raw.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(raw.requestId)) {
        return problem(res, 400, 'The message identifier is invalid.');
      }
      const author = publicPerson(req.account);
      const payload = {
        room: req.room,
        to: req.peerId,
        text,
        author,
        requestId: raw.requestId,
        createdAt: new Date(),
        ...(attachment && { attachment }),
      };
      if (raw.replyTo !== undefined) {
        if (typeof raw.replyTo !== 'string' || !idPattern.test(raw.replyTo))
          return problem(res, 400, 'The reply is invalid.');
        payload.replyTo = raw.replyTo;
      }
      const duplicateQuery = { 'author.id': author.id, requestId: raw.requestId };
      async function acknowledgeRetry(existing) {
        if (
          existing?.room === req.room &&
          existing.replyTo === payload.replyTo &&
          existing.initialDigest === digest
        ) {
          const [message] = await withReplies([existing]);
          return res.json({ message });
        }
        return problem(res, 409, 'Send this message again.');
      }
      const digest = createHash('sha256')
        .update(
          JSON.stringify([
            text,
            attachment && [attachment.name, attachment.hash, attachment.type],
            payload.replyTo,
          ]),
        )
        .digest('hex');
      payload.initialDigest = digest;
      const existing = await messages.findOne(duplicateQuery, { projection: metadataOnly });
      if (existing) {
        if (
          !existing.initialDigest &&
          existing.room === req.room &&
          existing.text === text &&
          !attachment &&
          !payload.replyTo
        ) {
          return res.json({ message: renderMessage(existing) });
        }
        return acknowledgeRetry(existing);
      }
      if (
        payload.replyTo &&
        !(await messages.findOne(
          { _id: new ObjectId(payload.replyTo), room: req.room, deletedAt: { $exists: false } },
          { projection: { _id: 1 } },
        ))
      ) {
        return problem(res, 404, 'The original message is unavailable.');
      }
      try {
        payload._id = (await messages.insertOne(payload)).insertedId;
      } catch (error) {
        if (error.code !== 11000) throw error;
        return acknowledgeRetry(await messages.findOne(duplicateQuery, { projection: metadataOnly }));
      }
      const [message] = await withReplies([payload]);
      publishMessage('message', message);
      res.status(201).json({ message });
    },
  );

  api.get('/messages/:peer/:id/attachment', identify, chatOnly, getRoom, getMessageId, async (req, res) => {
    const record = await messages.findOne(req.messageQuery, { projection: { attachment: 1 } });
    const attachment = record?.attachment;
    if (!attachment) return problem(res, 404, 'File not found.');
    if (attachment.type === 'application/octet-stream' || req.query.download === '1') {
      res.attachment(attachment.name).type('application/octet-stream');
    } else res.type(attachment.type);
    res.send(Buffer.from(attachment.data.value()));
  });

  api.patch('/messages/:peer/:id/saved', identify, chatOnly, getRoom, getMessageId, async (req, res) => {
    if (typeof req.body?.saved !== 'boolean') return problem(res, 400, 'Choose a save setting.');
    const key = { userId: req.account._id, messageId: req.messageQuery._id };
    if (req.body.saved) {
      if (!(await messages.findOne(req.messageQuery, { projection: { _id: 1 } })))
        return problem(res, 404, 'Message not found.');
      try {
        await saved.updateOne(key, { $setOnInsert: { savedAt: new Date() } }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    } else await saved.deleteOne(key);
    publishPersonal(req.account._id, 'saved');
    res.sendStatus(204);
  });

  api.patch('/messages/:peer/:id', identify, chatOnly, getRoom, getMessageId, async (req, res) => {
    const { text, reaction } = req.body || {};
    const me = req.account._id.toHexString();
    const query = req.messageQuery;
    let update;
    if (typeof text === 'string' && reaction === undefined) {
      if (text.trim().length > 4000) return problem(res, 400, 'Enter a message up to 4,000 characters.');
      query['author.id'] = me;
      if (!text.trim()) query['attachment.name'] = { $exists: true };
      update = { $set: { text: text.trim(), editedAt: new Date() } };
    } else if (text === undefined && (reaction === null || reactions.includes(reaction))) {
      const key = `reactions.${me}`;
      update = reaction === null ? { $unset: { [key]: '' } } : { $set: { [key]: reaction } };
    } else return problem(res, 400, 'Choose a valid message change.');
    update.$inc = { version: 1 };
    const record = await messages.findOneAndUpdate(query, update, {
      returnDocument: 'after',
      projection: metadataOnly,
    });
    if (!record) return problem(res, 404, 'This message could not be changed.');
    const [message] = await withReplies([record]);
    publishMessage('message-updated', message);
    res.json({ message });
  });

  api.delete('/messages/:peer/:id', identify, chatOnly, getRoom, getMessageId, async (req, res) => {
    const query = { ...req.messageQuery, 'author.id': req.account._id.toHexString() };
    const record = await messages.findOneAndUpdate(
      query,
      {
        $inc: { version: 1 },
        $set: { deletedAt: new Date(), text: '' },
        $unset: { attachment: '', reactions: '', replyTo: '', editedAt: '' },
      },
      { returnDocument: 'after', projection: metadataOnly },
    );
    if (!record) return problem(res, 404, 'This message could not be deleted.');
    await saved.deleteMany({ messageId: record._id });
    const message = renderMessage(record);
    publishMessage('message-updated', message);
    res.json({ message });
  });
}
