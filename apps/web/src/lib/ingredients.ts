import {
  CreateIngredientDocument,
  DeleteIngredientDocument,
  IngredientDetailDocument,
  type IngredientDetailQuery,
  IngredientNameOwnerDocument,
  IngredientsPageDocument,
  SaveIngredientDocument,
  SearchIngredientsDocument,
} from "~/graphql/generated";
import { useMutationAction } from "~/lib/apollo/cache-coordinator-provider";

import { useApolloClient } from "@apollo/client/react";
import {
  type IngredientCreateInput,
  type IngredientDetail,
  type IngredientOption,
  type IngredientSaveInput,
  isIngredientStoredProperty,
} from "@peas/features";
import { useCallback, useEffect, useState } from "react";

/** Narrow GraphQL ingredient detail to the features IngredientDetail shape. */
export function toIngredientDetail(
  ingredient: IngredientDetailQuery["ingredient"]
): IngredientDetail | null {
  if (!ingredient) return null;
  return {
    ...ingredient,
    propertyStates: ingredient.propertyStates.flatMap(
      ({ property, ...state }) =>
        isIngredientStoredProperty(property) ? [{ ...state, property }] : []
    ),
  };
}

/** Fetches one catalog ingredient by id for annotator / embed previews. */
export function useLoadIngredient() {
  const client = useApolloClient();
  return useCallback(
    async (id: string): Promise<IngredientDetail | null> => {
      const { data } = await client.query({
        query: IngredientDetailDocument,
        variables: { id },
        fetchPolicy: "network-only",
      });
      return toIngredientDetail(data?.ingredient ?? null);
    },
    [client]
  );
}

/**
 * Ingredient catalog actions for the note annotator: load/save/create/search and category suggestions.
 */
export function useIngredientAnnotatorActions() {
  const client = useApolloClient();
  const onLoadIngredient = useLoadIngredient();
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void client
      .query({
        query: IngredientsPageDocument,
        variables: { view: "all" },
        fetchPolicy: "cache-first",
      })
      .then(({ data }) => {
        if (!cancelled)
          setCategoryOptions(data?.ingredientCategoryNames ?? []);
      })
      .catch(() => {
        if (!cancelled) setCategoryOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  const onSaveIngredient = useMutationAction(SaveIngredientDocument, {
    variables: (input: IngredientSaveInput) => ({ input }),
    payload: (result) => result.saveIngredient,
    result: (result) => ({ nextId: result.saveIngredient.nextId ?? null }),
  });

  const onDeleteIngredient = useMutationAction(DeleteIngredientDocument, {
    variables: (id: string) => ({ id }),
    payload: (result) => result.deleteIngredient,
  });

  const createMutation = useMutationAction(CreateIngredientDocument, {
    variables: (input: IngredientCreateInput) => ({ input }),
    payload: (result) => result.createIngredient,
    result: (result) => ({ id: result.createIngredient.id ?? "" }),
  });

  const onCreateIngredient = useCallback(
    async (input: IngredientCreateInput): Promise<IngredientDetail | null> => {
      const result = await createMutation(input);
      if (!result.success || !result.data?.id) return null;
      return onLoadIngredient(result.data.id);
    },
    [createMutation, onLoadIngredient]
  );

  const onSearchIngredients = useCallback(
    async (query: string, excludeId?: string): Promise<IngredientOption[]> => {
      const { data } = await client.query({
        query: SearchIngredientsDocument,
        variables: { query, excludeId: excludeId ?? null },
        fetchPolicy: "network-only",
      });
      return data?.searchIngredients ?? [];
    },
    [client]
  );

  const onCheckName = useCallback(
    async (
      name: string,
      excludeId: string
    ): Promise<IngredientOption | null> => {
      const { data } = await client.query({
        query: IngredientNameOwnerDocument,
        variables: { name, excludeId },
        fetchPolicy: "network-only",
      });
      return data?.ingredientNameOwner ?? null;
    },
    [client]
  );

  return {
    onLoadIngredient,
    onSaveIngredient,
    onDeleteIngredient,
    onCreateIngredient,
    onSearchIngredients,
    onCheckName,
    categoryOptions,
  };
}
