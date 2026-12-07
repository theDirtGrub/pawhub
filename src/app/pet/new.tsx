import { router } from 'expo-router';
import { PetForm } from '../../components/pet';
import { Screen } from '../../components/ui';
import { useStore } from '../../store/store';

export default function NewPet() {
  const { savePet } = useStore();
  return (
    <Screen>
      <PetForm
        onCancel={() => router.back()}
        onSave={(pet) => {
          savePet(pet);
          router.replace(`/pet/${pet.id}`);
        }}
      />
    </Screen>
  );
}
