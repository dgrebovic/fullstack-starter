"use client";

import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { formString } from "~/lib/form";
import { api } from "~/trpc/react";

export function Posts() {
  const [posts] = api.post.listMine.useSuspenseQuery();
  const utils = api.useUtils();
  const [name, setName] = useState("");

  const createPost = api.post.create.useMutation({
    onSuccess: async () => {
      setName("");
      await utils.post.listMine.invalidate();
    },
  });
  const deletePost = api.post.delete.useMutation({
    onSuccess: () => utils.post.listMine.invalidate(),
  });

  return (
    <section className="space-y-4" aria-labelledby="posts-heading">
      <div className="flex items-center justify-between">
        <h1 id="posts-heading" className="text-xl font-semibold">
          Tvoje beleške
        </h1>
      </div>
      <form
        className="flex gap-2"
        // action (ne onSubmit): React ponavlja slanje poslato pre hidracije.
        action={(form) => createPost.mutate({ name: formString(form, "name") })}
      >
        <Input
          name="name"
          aria-label="Nova beleška"
          placeholder="Napiši belešku"
          value={name}
          maxLength={256}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={createPost.isPending || !name.trim()}>
          {createPost.isPending ? "Čuvam…" : "Sačuvaj"}
        </Button>
      </form>
      {(createPost.error ?? deletePost.error) && (
        <p role="alert" className="text-destructive text-sm">
          {(createPost.error ?? deletePost.error)?.message}
        </p>
      )}
      {posts.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Još nema beležaka. Dodaj prvu iznad.
        </p>
      ) : (
        <ul className="divide-border border-border divide-y rounded-md border">
          {posts.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <span className="truncate">{p.name}</span>
              <span className="flex shrink-0 items-center gap-3">
                <time
                  className="text-muted-foreground text-sm"
                  dateTime={p.createdAt.toISOString()}
                >
                  {p.createdAt.toLocaleDateString("sr-Latn")}
                </time>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Obriši belešku ${p.name}`}
                  disabled={deletePost.isPending}
                  onClick={() => deletePost.mutate({ id: p.id })}
                >
                  Obriši
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
