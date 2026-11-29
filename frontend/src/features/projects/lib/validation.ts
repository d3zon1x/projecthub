export const PROJECT_NAME_MAX = 120;
export const PROJECT_DESCRIPTION_MAX = 4000;

export interface ProjectFormValues {
  name: string;
  description: string;
}

export function validateProject({ name, description }: ProjectFormValues) {
  const errors: Partial<Record<keyof ProjectFormValues, string>> = {};
  if (!name.trim()) errors.name = 'Enter a project name.';
  else if (name.length > PROJECT_NAME_MAX) {
    errors.name = `Name is at most ${PROJECT_NAME_MAX} characters long.`;
  }
  if (description.length > PROJECT_DESCRIPTION_MAX) {
    errors.description = `Description is at most ${PROJECT_DESCRIPTION_MAX} characters long.`;
  }
  return errors;
}
