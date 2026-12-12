/**
 * 発見の既読。App を開いているあいだだけ覚え、開き直すと (新しい結果が届くと) すべて未読に戻る (#99)。
 *
 * @example
 * const read = createReadState(collection.discoveries.map(({ id }) => id));
 * read.markRead(discovery.id);
 * read.hasUnread(); // => 「他の発見を見る」を出すか
 */
export const createReadState = (ids: readonly string[]) => {
  const read = new Set<string>();
  return {
    markRead: (id: string) => {
      read.add(id);
    },
    isRead: (id: string) => read.has(id),
    hasUnread: () => ids.some((id) => !read.has(id)),
  };
};
